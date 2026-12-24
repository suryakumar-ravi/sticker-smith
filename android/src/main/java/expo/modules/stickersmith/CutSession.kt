package expo.modules.stickersmith

import kotlin.math.ceil

// One photo being cut out: src/session.ts in Kotlin, step for step, so
// phones and browsers cut the same. Change one, change the other.

/**
 * How the photo is cut: its subjects (the cut-out the model found, or the
 * colour cut-out), the whole photo, or a shape.
 */
enum class CutMode(val id: String, val shape: Shape?) {
  AUTO("auto", null),
  WHOLE("whole", null),
  CIRCLE("circle", Shape.CIRCLE),
  SQUARE("square", Shape.SQUARE),
  HEART("heart", Shape.HEART),
  STAR("star", Shape.STAR);

  companion object {
    fun of(id: String?): CutMode? = entries.firstOrNull { it.id == id }
  }
}

/** One step. Points and sizes are in the photo's pixels. */
sealed class CutOp {
  /** Keep or drop the subject at (x, y). */
  class Subject(val x: Double, val y: Double) : CutOp()
  class Mode(val mode: CutMode) : CutOp()
  /** An erase or restore stroke: x, y pairs, `r` pixels each side. */
  class Brush(val pts: DoubleArray, val r: Double, val restore: Boolean) : CutOp()
  /** A lasso round the x, y pairs: what it holds is kept alone, cut away or brought back. */
  class Lasso(val pts: DoubleArray, val how: Paint) : CutOp()
  /** The magic wand, tapped at (x, y). */
  class Wand(val x: Double, val y: Double) : CutOp()
}

/** How the subjects were found: by the cut-out model, by colour, or not at all. */
enum class CutHow(val id: String) { MODEL("model"), COLOUR("colour"), NONE("none") }

class Subject(
  val box: Box,
  /** The whole photo's size, kept where the subject is. */
  val mask: ByteArray,
)

/** What an editor shows about the cut. */
class CutState(
  val w: Int,
  val h: Int,
  val subjects: List<Box>,
  val keep: List<Boolean>,
  val mode: CutMode,
  /** The box around what's kept, or null when nothing is. */
  val box: Box?,
  val canUndo: Boolean,
  val canRedo: Boolean,
  val how: CutHow,
  /** What the photo shows, in a few words, when the phone can tell: to find the sticker by later. */
  val labels: List<String>,
)

/** Steps kept to undo. Each holds a mask, a byte a pixel: 1 MB for a 1024 px photo. */
const val HISTORY = 24
/** A subject smaller than this share of the photo is a speck, not a subject. */
const val SUBJECT_MIN = 0.015
/** At most this many subjects can be tapped. */
const val SUBJECTS_MAX = 6

private class Step(val mask: ByteArray, val keep: List<Boolean>, val mode: CutMode)

/** The colour cut-out's pieces, as subjects: each big one on its own, with a soft edge. */
fun subjectsFromMask(mask: ByteArray, w: Int, h: Int): List<Subject> =
  pieces(mask, w, h, ceil(w * h * SUBJECT_MIN).toInt())
    .take(SUBJECTS_MAX)
    .map { piece ->
      val own = ByteArray(w * h)
      for (p in piece.pixels) own[p] = 255.toByte()
      Subject(piece.box, soften(own, w, h))
    }

class CutSession(
  private val px: IntArray,
  val w: Int,
  val h: Int,
  private val subjects: List<Subject>,
  how: CutHow,
  private val labels: List<String> = emptyList(),
) {
  private val how: CutHow = if (subjects.isNotEmpty()) how else CutHow.NONE
  private val steps = ArrayList<Step>()
  private var at = 0

  init {
    val keep = subjects.map { true }
    val mode = if (subjects.isNotEmpty()) CutMode.AUTO else CutMode.WHOLE
    steps.add(Step(base(mode, keep), keep, mode))
  }

  private val step: Step
    get() = steps[at]

  /** What's kept now: a byte a pixel. */
  val mask: ByteArray
    get() = step.mask

  /** The mask a mode starts from, before any brush or wand. */
  private fun base(mode: CutMode, keep: List<Boolean>): ByteArray {
    if (mode == CutMode.WHOLE || (mode == CutMode.AUTO && subjects.isEmpty())) return ByteArray(w * h) { 255.toByte() }
    if (mode == CutMode.AUTO) {
      val out = ByteArray(w * h)
      subjects.forEachIndexed { i, s ->
        if (!keep[i]) return@forEachIndexed
        for (p in out.indices) if ((s.mask[p].toInt() and 0xFF) > (out[p].toInt() and 0xFF)) out[p] = s.mask[p]
      }
      return out
    }
    // A shape goes round the subjects that are kept, or the middle of the photo.
    val kept = if (subjects.isNotEmpty()) maskBox(base(CutMode.AUTO, keep), w, h) else null
    val place = shapePlace(w, h, kept)
    return shapeMask(w, h, mode.shape!!, place.cx, place.cy, place.side)
  }

  private fun push(step: Step) {
    while (steps.size > at + 1) steps.removeAt(steps.size - 1)
    steps.add(step)
    if (steps.size > HISTORY) steps.removeAt(0)
    at = steps.size - 1
  }

  /** Takes a step. False when it changed nothing, so there's nothing to undo. */
  fun apply(op: CutOp): Boolean {
    val now = step
    when (op) {
      is CutOp.Subject -> {
        val at = subjectAt(op.x, op.y)
        if (at < 0) return false
        // Tapping a subject in another mode goes back to the subjects, with that one kept.
        val keep = if (now.mode == CutMode.AUTO) now.keep.mapIndexed { i, k -> if (i == at) !k else k } else now.keep.mapIndexed { i, k -> if (i == at) true else k }
        push(Step(base(CutMode.AUTO, keep), keep, CutMode.AUTO))
        return true
      }
      is CutOp.Mode -> {
        // With no subjects, auto is the whole photo.
        val mode = if (op.mode == CutMode.AUTO && subjects.isEmpty()) CutMode.WHOLE else op.mode
        // Auto again brings every subject back, and any mode again clears the brush, the lasso and the wand.
        val keep = if (mode == CutMode.AUTO) subjects.map { true } else now.keep
        val mask = base(mode, keep)
        if (mode == now.mode && keep == now.keep && mask.contentEquals(now.mask)) return false
        push(Step(mask, keep, mode))
        return true
      }
      is CutOp.Brush, is CutOp.Lasso, is CutOp.Wand -> {
        val mask = now.mask.copyOf()
        val changed = when (op) {
          is CutOp.Brush -> brush(mask, w, h, op.pts, op.r, op.restore)
          is CutOp.Lasso -> lasso(mask, w, h, op.pts, op.how)
          is CutOp.Wand -> wand(px, mask, w, h, op.x, op.y) > 0
          else -> false
        }
        if (!changed) return false
        push(Step(mask, now.keep, now.mode))
        return true
      }
    }
  }

  fun undo(): Boolean {
    if (at == 0) return false
    at--
    return true
  }

  fun redo(): Boolean {
    if (at >= steps.size - 1) return false
    at++
    return true
  }

  fun state(): CutState {
    val now = step
    return CutState(
      w = w,
      h = h,
      subjects = subjects.map { it.box },
      keep = now.keep,
      mode = now.mode,
      box = maskBox(now.mask, w, h),
      canUndo = at > 0,
      canRedo = at < steps.size - 1,
      how = how,
      labels = labels,
    )
  }

  /** The cut-out as ARGB, into `out`. */
  fun cutout(out: IntArray) {
    applyMask(px, step.mask, out)
  }

  /** Which subject is at (x, y): the smallest whose mask keeps that pixel, or whose box holds it. */
  fun subjectAt(x: Double, y: Double): Int {
    val p = pixelAt(x, y, w, h)
    if (p < 0) return -1
    val ppx = p % w
    val ppy = p / w
    var best = -1
    var bestArea = Long.MAX_VALUE
    subjects.forEachIndexed { i, s ->
      val area = s.box.w.toLong() * s.box.h
      if ((s.mask[p].toInt() and 0xFF) >= 128 && area < bestArea) {
        best = i
        bestArea = area
      }
    }
    if (best >= 0) return best
    subjects.forEachIndexed { i, s ->
      val area = s.box.w.toLong() * s.box.h
      if (ppx >= s.box.x && ppy >= s.box.y && ppx < s.box.x + s.box.w && ppy < s.box.y + s.box.h && area < bestArea) {
        best = i
        bestArea = area
      }
    }
    return best
  }
}
