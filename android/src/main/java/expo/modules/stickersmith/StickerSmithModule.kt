package expo.modules.stickersmith

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.ColorSpace
import android.graphics.Matrix
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.util.Base64
import android.view.View
import androidx.exifinterface.media.ExifInterface
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.tasks.Task
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.label.ImageLabel
import com.google.mlkit.vision.label.ImageLabeling
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.util.Locale
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.RejectedExecutionException
import java.util.concurrent.TimeUnit
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/** A step that went wrong, with the code the app sees. */
private class StickerError(val code: String, message: String) : Exception(message)

/** A cut being made: its session, its files, and buffers kept for the next step. */
private class Held(val id: String, val session: CutSession, val photo: File) {
  var n = 0
  val cuts = ArrayDeque<File>()
  val out = IntArray(session.w * session.h)
  var bitmap: Bitmap? = null

  fun drop(dir: File) {
    bitmap?.recycle()
    bitmap = null
    photo.delete()
    cuts.forEach { it.delete() }
    cuts.clear()
    dir.listFiles { f -> f.name.startsWith("$id-") }?.forEach { it.delete() }
  }
}

/** The phone's sticker engine: src/native/module.ts says what each function does. */
class StickerSmithModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  /** Every step runs here, one at a time, in the order asked. */
  private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "sticker-smith") }
  private val sessions = LinkedHashMap<String, Held>()

  private val segmenterLazy = lazy {
    SubjectSegmentation.getClient(
      SubjectSegmenterOptions.Builder()
        .enableMultipleSubjects(SubjectSegmenterOptions.SubjectResultOptions.Builder().enableConfidenceMask().build())
        .build(),
    )
  }
  private val segmenter by segmenterLazy
  private val labelerLazy = lazy { ImageLabeling.getClient(ImageLabelerOptions.Builder().setConfidenceThreshold(LABEL_CONFIDENCE).build()) }
  private val labeler by labelerLazy

  override fun definition() = ModuleDefinition {
    Name("StickerSmith")

    OnCreate {
      // Sessions don't outlive the app: whatever an earlier run left goes.
      later { stickersDir().listFiles()?.forEach { it.delete() } }
    }

    OnDestroy {
      val held = synchronized(sessions) { sessions.values.toList().also { sessions.clear() } }
      later {
        held.forEach { it.drop(stickersDir()) }
        if (segmenterLazy.isInitialized()) segmenter.close()
        if (labelerLazy.isInitialized()) labeler.close()
      }
      worker.shutdown()
    }

    AsyncFunction("prepare") { promise: Promise ->
      work(promise) { prepare() }
    }

    AsyncFunction("open") { uri: String, maxSide: Int, promise: Promise ->
      work(promise) { open(uri, maxSide) }
    }

    AsyncFunction("apply") { session: String, op: Map<String, Any?>, promise: Promise ->
      work(promise) {
        val held = held(session)
        if (held.session.apply(parseOp(op))) write(held) else null
      }
    }

    AsyncFunction("undo") { session: String, promise: Promise ->
      work(promise) {
        val held = held(session)
        if (held.session.undo()) write(held) else null
      }
    }

    AsyncFunction("redo") { session: String, promise: Promise ->
      work(promise) {
        val held = held(session)
        if (held.session.redo()) write(held) else null
      }
    }

    Function("close") { session: String ->
      val held = synchronized(sessions) { sessions.remove(session) }
      // After any step still running for it, so its files go too.
      if (held != null) later { held.drop(stickersDir()) }
      Unit
    }

    // A view can only be drawn on the main thread; the rest of the work moves to the worker.
    AsyncFunction("capture") { tag: Int, promise: Promise ->
      capture(tag, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("finish") { uri: String, side: Int, pad: Double, outline: Map<String, Any?>?, maxBytes: Int, promise: Promise ->
      work(promise) { finish(uri, side, pad, outline, maxBytes) }
    }
  }

  /** `block` on the worker, its result resolved or its error rejected with a code. */
  private fun work(promise: Promise, block: () -> Any?) {
    try {
      worker.execute {
        try {
          promise.resolve(block())
        } catch (e: StickerError) {
          promise.reject(e.code, e.message, null)
        } catch (e: OutOfMemoryError) {
          promise.reject("memory", "The photo is too big for this phone to cut out.", e)
        } catch (e: Throwable) {
          promise.reject("failed", e.message ?: e.toString(), e)
        }
      }
    } catch (e: RejectedExecutionException) {
      promise.reject("closed", "The sticker engine has closed.", e)
    }
  }

  /** `block` on the worker, for clean-ups no one waits for. */
  private fun later(block: () -> Unit) {
    try {
      worker.execute {
        try {
          block()
        } catch (_: Throwable) {
        }
      }
    } catch (_: RejectedExecutionException) {
    }
  }

  /** Kept once known, so clean-ups still find it after the React context has gone. */
  @Volatile private var dir: File? = null

  private fun stickersDir(): File = (dir ?: File(context.cacheDir, "sticker-smith").also { dir = it }).apply { mkdirs() }

  private fun held(id: String): Held =
    synchronized(sessions) { sessions[id] } ?: throw StickerError("no-session", "That cut-out has been closed.")

  // ── the model ──────────────────────────────────────────────────────────

  private fun prepare(): String {
    return try {
      val ctx = context
      if (GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(ctx) != ConnectionResult.SUCCESS) return "unavailable"
      val client = ModuleInstall.getClient(ctx)
      val available = Tasks.await(client.areModulesAvailable(segmenter, labeler), PREPARE_WAIT_S, TimeUnit.SECONDS)
      if (available.areModulesAvailable()) return "ready"
      // Play services fetches them in its own time; the next photo checks again.
      client.installModules(ModuleInstallRequest.newBuilder().addApi(segmenter).addApi(labeler).build())
      "downloading"
    } catch (e: Exception) {
      "unavailable"
    }
  }

  // ── a photo ────────────────────────────────────────────────────────────

  private fun open(uri: String, maxSide: Int): Map<String, Any?> {
    val bitmap = decodePhoto(uri, max(1, maxSide))
    val w = bitmap.width
    val h = bitmap.height
    val px = IntArray(w * h)
    bitmap.getPixels(px, 0, w, 0, 0, w, h)

    // The labels run while the cut-out does.
    val image = InputImage.fromBitmap(bitmap, 0)
    val labelTask = try {
      labeler.process(image)
    } catch (e: Exception) {
      null
    }
    val segmentTask = try {
      segmenter.process(image)
    } catch (e: Exception) {
      null
    }
    var how = CutHow.MODEL
    var subjects = modelSubjects(segmentTask, w, h)
    if (subjects.isNullOrEmpty()) {
      how = CutHow.COLOUR
      subjects = subjectsFromMask(colourCut(px, w, h), w, h)
    }
    val labels = labels(labelTask)

    val id = UUID.randomUUID().toString().replace("-", "")
    val dir = stickersDir()
    // A JPEG has no transparency: a photo with clear parts would get black ones.
    val clear = px.any { (it ushr 24) != 0xFF }
    val photo = File(dir, if (clear) "$id-photo.png" else "$id-photo.jpg")
    FileOutputStream(photo).use {
      if (clear) bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) else bitmap.compress(Bitmap.CompressFormat.JPEG, PHOTO_QUALITY, it)
    }
    // Only once ML Kit is done with it: a task that timed out may still be reading it.
    if ((segmentTask?.isComplete ?: true) && (labelTask?.isComplete ?: true)) bitmap.recycle()

    val held = Held(id, CutSession(px, w, h, subjects, how, labels), photo)
    val dropped = synchronized(sessions) {
      sessions[id] = held
      // Sessions the app forgot to close: at most a few photos' worth stay in memory.
      val extra = sessions.keys.take(max(0, sessions.size - SESSIONS_MAX))
      extra.mapNotNull { sessions.remove(it) }
    }
    dropped.forEach { it.drop(dir) }
    return try {
      write(held)
    } catch (e: Throwable) {
      // The app never hears of this session, so it can't close it.
      synchronized(sessions) { sessions.remove(id) }
      held.drop(dir)
      throw e
    }
  }

  /**
   * The photo, made at most `maxSide` on its longest side and turned upright,
   * as ARGB_8888 in sRGB.
   */
  private fun decodePhoto(uri: String, maxSide: Int): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    openStream(uri).use { BitmapFactory.decodeStream(it, null, bounds) }
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw StickerError("bad-image", "That isn't a photo this phone can open.")
    val longest = max(bounds.outWidth, bounds.outHeight)
    var sample = 1
    while (longest / (sample * 2) >= maxSide) sample *= 2
    val options = decodeOptions().apply { inSampleSize = sample }
    val decoded = openStream(uri).use { BitmapFactory.decodeStream(it, null, options) }
      ?: throw StickerError("bad-image", "That isn't a photo this phone can open.")

    var bitmap = decoded
    val scale = min(1.0, maxSide.toDouble() / max(decoded.width, decoded.height))
    val tw = max(1, jsRound(decoded.width * scale))
    val th = max(1, jsRound(decoded.height * scale))
    if (tw != decoded.width || th != decoded.height) {
      bitmap = Bitmap.createScaledBitmap(decoded, tw, th, true)
      if (bitmap !== decoded) decoded.recycle()
    }
    val turn = orientation(readOrientation(uri))
    if (turn != null) {
      val turned = Bitmap.createBitmap(bitmap, 0, 0, bitmap.width, bitmap.height, turn, true)
      if (turned !== bitmap) bitmap.recycle()
      bitmap = turned
    }
    if (bitmap.config != Bitmap.Config.ARGB_8888) {
      val copy = bitmap.copy(Bitmap.Config.ARGB_8888, false)
      bitmap.recycle()
      bitmap = copy
    }
    return bitmap
  }

  private fun decodeOptions() = BitmapFactory.Options().apply {
    inPreferredConfig = Bitmap.Config.ARGB_8888
    if (Build.VERSION.SDK_INT >= 26) inPreferredColorSpace = ColorSpace.get(ColorSpace.Named.SRGB)
  }

  private fun openStream(uri: String): InputStream {
    val parsed = Uri.parse(uri)
    return try {
      when (parsed.scheme) {
        null, "file" -> FileInputStream(parsed.path ?: uri)
        else -> context.contentResolver.openInputStream(parsed)
      } ?: throw StickerError("no-file", "That photo can't be found.")
    } catch (e: StickerError) {
      throw e
    } catch (e: Exception) {
      throw StickerError("no-file", "That photo can't be found.")
    }
  }

  private fun readOrientation(uri: String): Int =
    try {
      openStream(uri).use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
    } catch (e: Exception) {
      ExifInterface.ORIENTATION_NORMAL
    }

  /** What turns a photo upright from its EXIF orientation, or null when it is already. */
  private fun orientation(exif: Int): Matrix? {
    val m = Matrix()
    when (exif) {
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> m.setScale(-1f, 1f)
      ExifInterface.ORIENTATION_ROTATE_180 -> m.setRotate(180f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> m.setScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> {
        m.setRotate(90f)
        m.postScale(-1f, 1f)
      }
      ExifInterface.ORIENTATION_ROTATE_90 -> m.setRotate(90f)
      ExifInterface.ORIENTATION_TRANSVERSE -> {
        m.setRotate(-90f)
        m.postScale(-1f, 1f)
      }
      ExifInterface.ORIENTATION_ROTATE_270 -> m.setRotate(-90f)
      else -> return null
    }
    return m
  }

  /**
   * The model's subjects, each as a whole-photo mask from its confidence:
   * specks dropped, biggest first. Null when the model isn't on the phone,
   * fails or takes too long.
   */
  private fun modelSubjects(task: Task<com.google.mlkit.vision.segmentation.subject.SubjectSegmentationResult>?, w: Int, h: Int): List<Subject>? {
    if (task == null) return null
    val result = try {
      Tasks.await(task, MODEL_WAIT_S, TimeUnit.SECONDS)
    } catch (e: Exception) {
      return null
    }
    val least = ceil(w * h * SUBJECT_MIN)
    val found = ArrayList<Pair<Int, Subject>>()
    for (s in result.subjects) {
      val confidence = s.confidenceMask ?: continue
      val sw = s.width
      val sh = s.height
      if (sw <= 0 || sh <= 0 || confidence.capacity() < sw * sh) continue
      val mask = ByteArray(w * h)
      var area = 0
      for (yy in 0 until sh) {
        val y = s.startY + yy
        if (y < 0 || y >= h) continue
        for (xx in 0 until sw) {
          val x = s.startX + xx
          if (x < 0 || x >= w) continue
          val c = confidence.get(yy * sw + xx)
          val v = jsRound(max(0.0, min(1.0, (c - CONFIDENCE_LOW) / CONFIDENCE_SPAN)) * 255)
          mask[y * w + x] = v.toByte()
          if (v >= 128) area++
        }
      }
      if (area < least) continue
      val x0 = max(0, s.startX)
      val y0 = max(0, s.startY)
      val box = Box(x0, y0, min(w, s.startX + sw) - x0, min(h, s.startY + sh) - y0)
      found.add(area to Subject(box, mask))
    }
    return found.sortedByDescending { it.first }.take(SUBJECTS_MAX).map { it.second }
  }

  private fun labels(task: Task<List<ImageLabel>>?): List<String> {
    if (task == null) return emptyList()
    return try {
      Tasks.await(task, LABEL_WAIT_S, TimeUnit.SECONDS)
        .sortedByDescending { it.confidence }
        .map { it.text.trim().lowercase(Locale.ROOT) }
        .filter { it.isNotEmpty() }
        .distinct()
        .take(LABELS_MAX)
    } catch (e: Exception) {
      emptyList()
    }
  }

  // ── steps ──────────────────────────────────────────────────────────────

  private fun parseOp(op: Map<String, Any?>): CutOp {
    val bad = StickerError("bad-op", "There's no such step.")
    fun num(v: Any?): Double = (v as? Number)?.toDouble()?.takeIf { it.isFinite() } ?: throw bad
    fun points(v: Any?): DoubleArray {
      val pts = v as? List<*> ?: throw bad
      return DoubleArray(pts.size) { num(pts[it]) }
    }
    return when (op["k"]) {
      "subject" -> CutOp.Subject(num(op["x"]), num(op["y"]))
      "mode" -> CutOp.Mode(CutMode.of(op["mode"] as? String) ?: throw bad)
      "brush" -> CutOp.Brush(points(op["pts"]), num(op["r"]), op["restore"] == true)
      "lasso" -> CutOp.Lasso(points(op["pts"]), Paint.entries.firstOrNull { it.id == op["how"] } ?: throw bad)
      "wand" -> CutOp.Wand(num(op["x"]), num(op["y"]))
      else -> throw bad
    }
  }

  /** The cut-out as it is now, in a new file, and the state to show with it. */
  private fun write(held: Held): Map<String, Any?> {
    val session = held.session
    val w = session.w
    val h = session.h
    session.cutout(held.out)
    val bitmap = held.bitmap ?: Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).also { held.bitmap = it }
    bitmap.setPixels(held.out, 0, w, 0, 0, w, h)
    held.n++
    val file = File(stickersDir(), "${held.id}-${held.n}.png")
    FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    held.cuts.addLast(file)
    while (held.cuts.size > CUTS_KEPT) held.cuts.removeFirst().delete()

    val state = session.state()
    return mapOf(
      "session" to held.id,
      "photo" to "file://${held.photo.absolutePath}",
      "cut" to "file://${file.absolutePath}",
      "w" to state.w,
      "h" to state.h,
      "subjects" to state.subjects.map { boxMap(it) },
      "keep" to state.keep,
      "mode" to state.mode.id,
      "box" to state.box?.let { boxMap(it) },
      "canUndo" to state.canUndo,
      "canRedo" to state.canRedo,
      "how" to state.how.id,
      "labels" to state.labels,
    )
  }

  private fun boxMap(b: Box): Map<String, Any?> = mapOf("x" to b.x, "y" to b.y, "w" to b.w, "h" to b.h)

  // ── the sticker ────────────────────────────────────────────────────────

  /** A view as it's drawn, at the screen's own pixels, on nothing: a PNG's file. On the main thread. */
  private fun capture(tag: Int, promise: Promise) {
    val bitmap = try {
      val view = appContext.findView<View>(tag) ?: throw StickerError("no-view", "The sticker isn't on the screen.")
      if (view.width <= 0 || view.height <= 0) throw StickerError("no-view", "The sticker has no size yet.")
      Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { view.draw(Canvas(it)) }
    } catch (e: StickerError) {
      return promise.reject(e.code, e.message, null)
    } catch (e: OutOfMemoryError) {
      return promise.reject("memory", "The sticker is too big for this phone to draw.", e)
    } catch (e: Exception) {
      return promise.reject("failed", e.message ?: e.toString(), e)
    }
    work(promise) {
      try {
        val file = File(stickersDir(), "$SHOT${UUID.randomUUID()}.png")
        FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        "file://${file.absolutePath}"
      } finally {
        bitmap.recycle()
      }
    }
  }

  /** A capture of ours goes once it's been read. */
  private fun dropShot(uri: String) {
    val file = File(Uri.parse(uri).path ?: return)
    if (file.name.startsWith(SHOT) && file.parentFile == stickersDir()) file.delete()
  }

  private fun finish(uri: String, side: Int, pad: Double, outline: Map<String, Any?>?, maxBytes: Int): Map<String, Any?> {
    if (side <= 0) throw StickerError("bad-size", "A sticker needs a size.")
    val src = openStream(uri).use { BitmapFactory.decodeStream(it, null, decodeOptions()) }
      ?: throw StickerError("bad-image", "The sticker's picture can't be read.")
    dropShot(uri)
    val out = try {
      val w = src.width
      val h = src.height
      val px = IntArray(w * h)
      src.getPixels(px, 0, w, 0, 0, w, h)
      val box = alphaBox(px, w, h, 8) ?: throw StickerError("empty", "Nothing shows in the sticker.")
      val fit = fitBox(box, side, pad)
      val square = Bitmap.createBitmap(side, side, Bitmap.Config.ARGB_8888)
      Canvas(square).drawBitmap(
        src,
        Rect(box.x, box.y, box.x + box.w, box.y + box.h),
        Rect(fit.x, fit.y, fit.x + fit.w, fit.y + fit.h),
        android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG),
      )
      square
    } finally {
      src.recycle()
    }
    try {
      if (outline != null) {
        val colour = hexColour(outline["colour"] as? String ?: "") ?: intArrayOf(255, 255, 255)
        val radius = (outline["radius"] as? Number)?.toDouble() ?: 0.0
        val px = IntArray(side * side)
        out.getPixels(px, 0, side, 0, 0, side, side)
        outline(px, side, side, radius, colour)
        out.setPixels(px, 0, side, 0, 0, side, side)
      }
      val bytes = webp(out, maxBytes) ?: throw StickerError("too-big", "The sticker can't be made small enough.")
      return mapOf("data" to Base64.encodeToString(bytes, Base64.NO_WRAP), "w" to side, "h" to side)
    } finally {
      out.recycle()
    }
  }

  /** WebP with transparency, at the best quality that fits in `maxBytes`; null when none does. */
  @Suppress("DEPRECATION")
  private fun webp(bitmap: Bitmap, maxBytes: Int): ByteArray? {
    val format = if (Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
    val buffer = ByteArrayOutputStream()
    for (quality in WEBP_QUALITIES) {
      buffer.reset()
      bitmap.compress(format, quality, buffer)
      if (buffer.size() <= maxBytes) return buffer.toByteArray()
    }
    return null
  }

  private companion object {
    /** Labels this sure, or more, are kept. */
    const val LABEL_CONFIDENCE = 0.7f
    const val LABELS_MAX = 5
    /** The cut-out model's confidence, mapped so this much is cut away… */
    const val CONFIDENCE_LOW = 0.25
    /** …and this much more is fully kept. */
    const val CONFIDENCE_SPAN = 0.5
    /** How long a photo waits for the cut-out model before cutting by colour. */
    const val MODEL_WAIT_S = 15L
    /** And for the labels, which run alongside it. */
    const val LABEL_WAIT_S = 3L
    const val PREPARE_WAIT_S = 10L
    const val PHOTO_QUALITY = 92
    /** What a capture's file name starts with. */
    const val SHOT = "shot-"
    /** Cut-out files kept per session: the one showing, and the one before while it swaps. */
    const val CUTS_KEPT = 2
    const val SESSIONS_MAX = 3
    val WEBP_QUALITIES = intArrayOf(90, 80, 70, 60, 50, 40)
  }
}
