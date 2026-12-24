package expo.modules.stickersmith

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

// The cut-out's pixel work: src/pixels.ts in Kotlin, step for step, so phones
// and browsers cut the same. Change one, change the other.
//
// An image is ARGB, one Int a pixel (as Bitmap.getPixels gives it, not
// premultiplied), row by row: where the TypeScript reads rgba[p * 4 + c],
// this reads pixel p's channel c. A mask is one byte a pixel, read with
// `and 0xFF`: 0 is cut away, 255 is kept, anything between is a soft edge.

data class Box(val x: Int, val y: Int, val w: Int, val h: Int)

enum class Shape(val id: String) { CIRCLE("circle"), SQUARE("square"), HEART("heart"), STAR("star") }

/** JavaScript's Math.round: halves go up. */
internal fun jsRound(v: Double): Int = floor(v + 0.5).toInt()

private fun red(c: Int) = (c shr 16) and 0xFF
private fun green(c: Int) = (c shr 8) and 0xFF
private fun blue(c: Int) = c and 0xFF
private fun alpha(c: Int) = (c ushr 24) and 0xFF
private fun argb(a: Int, r: Int, g: Int, b: Int) = ((a and 0xFF) shl 24) or ((r and 0xFF) shl 16) or ((g and 0xFF) shl 8) or (b and 0xFF)

private const val ON: Byte = 255.toByte()

/** How far apart two colours are, 0 to about 441. */
private fun colourDistance(px: IntArray, p: Int, r: Double, g: Double, b: Double): Double {
  val c = px[p]
  val dr = red(c) - r
  val dg = green(c) - g
  val db = blue(c) - b
  return sqrt(dr * dr + dg * dg + db * db)
}

/**
 * Spreads from the `from` pixels already in `queue` to the ones beside them,
 * left, right, up and down, while `join` takes them. Returns how many are in
 * the queue at the end.
 */
private inline fun flood(queue: IntArray, from: Int, w: Int, h: Int, join: (q: Int, p: Int) -> Boolean): Int {
  var head = 0
  var tail = from
  val last = w * (h - 1)
  while (head < tail) {
    val p = queue[head++]
    val x = p % w
    if (x > 0 && join(p - 1, p)) queue[tail++] = p - 1
    if (x < w - 1 && join(p + 1, p)) queue[tail++] = p + 1
    if (p >= w && join(p - w, p)) queue[tail++] = p - w
    if (p < last && join(p + w, p)) queue[tail++] = p + w
  }
  return tail
}

/** A colour cut-out joins background pixels this close to the edge's colours… */
private const val CUT_GLOBAL = 52.0
/** …and this close to the pixel next to them, so it follows a soft gradient but stops at an edge. */
private const val CUT_LOCAL = 20.0
/** An edge colour counts as background when it covers this much of the edge. */
private const val EDGE_SHARE = 0.06
/** A pixel this clear is cut away already. */
private const val CLEAR = 8
/** Islands smaller than this share of the biggest piece are dropped. */
private const val ISLAND = 0.08

private class Bucket {
  var n = 0
  var r = 0L
  var g = 0L
  var b = 0L
}

/**
 * Cuts away the background touching the photo's edges, when the cut-out
 * model can't: the edge's main colours are taken as the background, and
 * grown inwards while the colour stays close. Pixels that are clear already
 * are background whatever colour they hide. Gives the whole photo back when
 * that finds almost nothing, or almost everything.
 */
fun colourCut(px: IntArray, w: Int, h: Int): ByteArray {
  val n = w * h
  fun clear(p: Int) = alpha(px[p]) < CLEAR
  // The edge's colours, in buckets of 16 a channel, in the order first seen.
  val counts = LinkedHashMap<Int, Bucket>()
  var edge = 0
  var clearEdge = false
  fun note(p: Int) {
    if (clear(p)) {
      clearEdge = true
      return
    }
    val c = px[p]
    val key = ((red(c) shr 4) shl 8) or ((green(c) shr 4) shl 4) or (blue(c) shr 4)
    val bucket = counts.getOrPut(key) { Bucket() }
    bucket.n++
    bucket.r += red(c)
    bucket.g += green(c)
    bucket.b += blue(c)
    edge++
  }
  for (x in 0 until w) {
    note(x)
    if (h > 1) note((h - 1) * w + x)
  }
  for (y in 1 until h - 1) {
    note(y * w)
    if (w > 1) note(y * w + w - 1)
  }
  val palette = counts.values
    .filter { it.n >= edge * EDGE_SHARE }
    .sortedByDescending { it.n }
    .take(4)
    .map { doubleArrayOf(it.r.toDouble() / it.n, it.g.toDouble() / it.n, it.b.toDouble() / it.n) }
  val full = ByteArray(n) { ON }
  if (palette.isEmpty() && !clearEdge) return full
  fun nearPalette(p: Int) = palette.any { colourDistance(px, p, it[0], it[1], it[2]) <= CUT_GLOBAL }

  // Grow the background from every edge pixel that looks like it.
  val bg = ByteArray(n)
  val queue = IntArray(n)
  var tail = 0
  fun seed(p: Int) {
    if (bg[p].toInt() == 0 && (clear(p) || nearPalette(p))) {
      bg[p] = 1
      queue[tail++] = p
    }
  }
  for (x in 0 until w) {
    seed(x)
    seed((h - 1) * w + x)
  }
  for (y in 0 until h) {
    seed(y * w)
    seed(y * w + w - 1)
  }
  flood(queue, tail, w, h) { q, p ->
    if (bg[q].toInt() != 0) return@flood false
    if (!clear(q)) {
      val c = px[p]
      // A clear pixel's colour says nothing about the one beside it.
      if (clear(p) || colourDistance(px, q, red(c).toDouble(), green(c).toDouble(), blue(c).toDouble()) > CUT_LOCAL || !nearPalette(q)) return@flood false
    }
    bg[q] = 1
    true
  }

  val mask = ByteArray(n)
  for (p in 0 until n) mask[p] = if (bg[p].toInt() != 0) 0 else ON
  keepBigPieces(mask, w, h)
  var kept = 0
  for (p in 0 until n) if (mask[p].toInt() != 0) kept++
  if (kept < n * 0.02 || kept > n * 0.98) return full
  return soften(mask, w, h)
}

/** A joined-up piece of a mask: its box, how many pixels it has, and which. */
class Piece(val box: Box, val area: Int, val pixels: IntArray)

/**
 * The kept pieces of a mask, biggest first: each piece's pixels, and its box.
 * Diagonal neighbours join a piece too.
 */
fun pieces(mask: ByteArray, w: Int, h: Int, min: Int = 1): List<Piece> {
  val n = w * h
  val seen = ByteArray(n)
  val queue = IntArray(n)
  val out = ArrayList<Piece>()
  for (start in 0 until n) {
    if (seen[start].toInt() != 0 || (mask[start].toInt() and 0xFF) < 128) continue
    var head = 0
    var tail = 0
    queue[tail++] = start
    seen[start] = 1
    var x0 = w
    var y0 = h
    var x1 = -1
    var y1 = -1
    while (head < tail) {
      val p = queue[head++]
      val x = p % w
      val y = (p - x) / w
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      for (dy in -1..1) {
        val yy = y + dy
        if (yy < 0 || yy >= h) continue
        for (dx in -1..1) {
          val xx = x + dx
          if (xx < 0 || xx >= w) continue
          val q = yy * w + xx
          if (seen[q].toInt() != 0 || (mask[q].toInt() and 0xFF) < 128) continue
          seen[q] = 1
          queue[tail++] = q
        }
      }
    }
    if (tail >= min) out.add(Piece(Box(x0, y0, x1 - x0 + 1, y1 - y0 + 1), tail, queue.copyOf(tail)))
  }
  // A stable sort, as JavaScript's is.
  return out.sortedByDescending { it.area }
}

/** Drops the specks: pieces much smaller than the biggest. */
private fun keepBigPieces(mask: ByteArray, w: Int, h: Int) {
  val all = pieces(mask, w, h)
  if (all.isEmpty()) return
  val min = all[0].area * ISLAND
  for (piece in all) {
    if (piece.area >= min) continue
    for (p in piece.pixels) mask[p] = 0
  }
}

/** A one-pixel soft edge: each pixel becomes the average of the 3 × 3 around it. */
fun soften(mask: ByteArray, w: Int, h: Int): ByteArray {
  val out = ByteArray(mask.size)
  for (y in 0 until h) {
    for (x in 0 until w) {
      var sum = 0
      var count = 0
      for (dy in -1..1) {
        val yy = y + dy
        if (yy < 0 || yy >= h) continue
        for (dx in -1..1) {
          val xx = x + dx
          if (xx < 0 || xx >= w) continue
          sum += mask[yy * w + xx].toInt() and 0xFF
          count++
        }
      }
      out[y * w + x] = jsRound(sum.toDouble() / count).toByte()
    }
  }
  return out
}

/** The pixel at (x, y), the nearest whole one, or -1 off the image. */
fun pixelAt(x: Double, y: Double, w: Int, h: Int): Int {
  if (!(x >= -0.5 && y >= -0.5 && x < w && y < h)) return -1
  return min(h - 1, jsRound(y)) * w + min(w - 1, jsRound(x))
}

/** The magic wand's reach: how close a colour has to be to the one tapped. */
const val WAND_TOLERANCE = 42.0

/**
 * The magic wand: cuts away the kept pixels joined to (x, y) whose colour is
 * close to the one there. Returns how many it took, so a tap on nothing is
 * no step to undo.
 */
fun wand(px: IntArray, mask: ByteArray, w: Int, h: Int, x: Double, y: Double, tolerance: Double = WAND_TOLERANCE): Int {
  val start = pixelAt(x, y, w, h)
  if (start < 0 || mask[start].toInt() == 0) return 0
  val c0 = px[start]
  val r = red(c0).toDouble()
  val g = green(c0).toDouble()
  val b = blue(c0).toDouble()
  val n = w * h
  val hit = ByteArray(n)
  val queue = IntArray(n)
  hit[start] = 1
  queue[0] = start
  val tail = flood(queue, 1, w, h) { q, _ ->
    if (hit[q].toInt() != 0 || mask[q].toInt() == 0 || colourDistance(px, q, r, g, b) > tolerance) return@flood false
    hit[q] = 1
    true
  }
  for (k in 0 until tail) mask[queue[k]] = 0
  // Pixels at the cut's edge that are nearly that colour go half-way, so it isn't jagged.
  flood(queue, tail, w, h) { q, _ ->
    if (hit[q].toInt() != 0 || mask[q].toInt() == 0) return@flood false
    val d = colourDistance(px, q, r, g, b)
    if (d <= tolerance * 1.6) mask[q] = min(mask[q].toInt() and 0xFF, jsRound(255 * ((d - tolerance) / (tolerance * 0.6)))).toByte()
    false
  }
  return tail
}

/**
 * A brush stroke on the mask: `pts` is x, y pairs in pixels, joined by
 * round-ended lines `radius` wide each side. Erase takes the pixels away,
 * restore keeps them; its edge is a pixel soft. Returns whether it touched any.
 */
fun brush(mask: ByteArray, w: Int, h: Int, pts: DoubleArray, radius: Double, restore: Boolean): Boolean {
  if (pts.size < 2 || radius <= 0) return false
  var x0 = Double.POSITIVE_INFINITY
  var y0 = Double.POSITIVE_INFINITY
  var x1 = Double.NEGATIVE_INFINITY
  var y1 = Double.NEGATIVE_INFINITY
  var k = 0
  while (k + 1 < pts.size) {
    x0 = min(x0, pts[k])
    x1 = max(x1, pts[k])
    y0 = min(y0, pts[k + 1])
    y1 = max(y1, pts[k + 1])
    k += 2
  }
  val bx0 = max(0, floor(x0 - radius - 1).toInt())
  val by0 = max(0, floor(y0 - radius - 1).toInt())
  val bx1 = min(w - 1, ceil(x1 + radius + 1).toInt())
  val by1 = min(h - 1, ceil(y1 + radius + 1).toInt())
  if (bx0 > bx1 || by0 > by1) return false
  // How much of each pixel in the stroke's box the brush covers, at most.
  val bw = bx1 - bx0 + 1
  val cover = FloatArray(bw * (by1 - by0 + 1))
  fun segment(ax: Double, ay: Double, cx: Double, cy: Double) {
    val sx0 = max(bx0, floor(min(ax, cx) - radius - 1).toInt())
    val sy0 = max(by0, floor(min(ay, cy) - radius - 1).toInt())
    val sx1 = min(bx1, ceil(max(ax, cx) + radius + 1).toInt())
    val sy1 = min(by1, ceil(max(ay, cy) + radius + 1).toInt())
    val dx = cx - ax
    val dy = cy - ay
    val len2 = dx * dx + dy * dy
    for (y in sy0..sy1) {
      for (x in sx0..sx1) {
        val ppx = x + 0.5 - ax
        val ppy = y + 0.5 - ay
        val t = if (len2 > 0) max(0.0, min(1.0, (ppx * dx + ppy * dy) / len2)) else 0.0
        val ex = ppx - t * dx
        val ey = ppy - t * dy
        val c = max(0.0, min(1.0, radius + 0.5 - sqrt(ex * ex + ey * ey)))
        val at = (y - by0) * bw + (x - bx0)
        if (c > cover[at].toDouble()) cover[at] = c.toFloat()
      }
    }
  }
  if (pts.size < 4) segment(pts[0], pts[1], pts[0], pts[1])
  k = 0
  while (k + 3 < pts.size) {
    segment(pts[k], pts[k + 1], pts[k + 2], pts[k + 3])
    k += 2
  }
  return paint(mask, w, Box(bx0, by0, bw, by1 - by0 + 1), cover, if (restore) Paint.RESTORE else Paint.ERASE)
}

/** What a stroke or a lasso does with what it covers: cut it away, bring it back, or keep it and nothing else. */
enum class Paint(val id: String) { ERASE("erase"), RESTORE("restore"), KEEP("keep") }

/** Puts `cover`, 0 to 1 for each pixel of `box`, on the mask. Returns whether it changed any. */
private fun paint(mask: ByteArray, w: Int, box: Box, cover: FloatArray, how: Paint): Boolean {
  var touched = false
  for (y in 0 until box.h) {
    for (x in 0 until box.w) {
      val c = cover[y * box.w + x].toDouble()
      if (c <= 0) continue
      val p = (box.y + y) * w + box.x + x
      val old = mask[p].toInt() and 0xFF
      val next = if (how == Paint.ERASE) jsRound(old * (1 - c)) else jsRound(old + (255 - old) * c)
      if (next != old) {
        mask[p] = next.toByte()
        touched = true
      }
    }
  }
  return touched
}

/**
 * A lasso: `pts` is the loop's x, y pairs in pixels, closed by itself. What
 * it holds is cut away, brought back, or kept with everything else cut away.
 * Each pixel is sampled four times, for a smooth edge. Where the loop
 * crosses itself, a part gone round twice is outside. Returns whether it
 * changed any pixel; a loop that holds nothing changes none.
 */
fun lasso(mask: ByteArray, w: Int, h: Int, pts: DoubleArray, how: Paint): Boolean {
  val n = pts.size / 2
  if (n < 3 || !pts.all { it.isFinite() }) return false
  val cover = FloatArray(w * h)
  var held = false
  val cross = DoubleArray(n)
  for (row in 0 until h * 2) {
    val y = row / 2.0 + 0.25
    var count = 0
    var j = n - 1
    for (i in 0 until n) {
      val yi = pts[i * 2 + 1]
      val yj = pts[j * 2 + 1]
      if ((yi > y) != (yj > y)) cross[count++] = ((pts[j * 2] - pts[i * 2]) * (y - yi)) / (yj - yi) + pts[i * 2]
      j = i
    }
    cross.sort(0, count)
    var k = 0
    while (k + 1 < count) {
      // Samples are at a quarter and three quarters of each pixel.
      val from = max(0.0, ceil((cross[k] - 0.25) * 2)).toInt()
      val to = min(w * 2.0, ceil((cross[k + 1] - 0.25) * 2)).toInt()
      for (col in from until to) {
        cover[(row shr 1) * w + (col shr 1)] += 0.25f
        held = true
      }
      k += 2
    }
  }
  if (!held) return false
  if (how != Paint.KEEP) return paint(mask, w, Box(0, 0, w, h), cover, how)
  var touched = false
  for (p in cover.indices) {
    val next = jsRound(cover[p] * 255.0).toByte()
    if (next == mask[p]) continue
    mask[p] = next
    touched = true
  }
  return touched
}

/** Whether (u, v), each -1 to 1 across the shape's square with v going down, is inside it. */
private fun insideShape(shape: Shape, u: Double, v: Double): Boolean {
  if (shape == Shape.CIRCLE) return u * u + v * v <= 1
  if (shape == Shape.SQUARE) {
    // A square with round corners, as an app icon is.
    val r = 0.36
    val qx = abs(u) - (1 - r)
    val qy = abs(v) - (1 - r)
    val out = hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r
    return out <= 0
  }
  if (shape == Shape.HEART) {
    val x = u * 1.2
    val y = 0.1 - v * 1.15
    val a = x * x + y * y - 1
    return a * a * a - x * x * y * y * y <= 0
  }
  // A five-pointed star, point up, chubby enough to hold a face.
  return insidePolygon(STAR, u, v)
}

private val STAR: DoubleArray = run {
  val out = DoubleArray(20)
  for (k in 0 until 10) {
    val r = if (k % 2 == 0) 1.0 else 0.5
    val a = -Math.PI / 2 + (k * Math.PI) / 5
    // Lowered a little, so the star sits in the middle of its square.
    out[k * 2] = r * cos(a)
    out[k * 2 + 1] = r * sin(a) + 0.1
  }
  out
}

private fun insidePolygon(poly: DoubleArray, x: Double, y: Double): Boolean {
  var inside = false
  var i = 0
  var j = poly.size - 2
  while (i < poly.size) {
    val xi = poly[i]
    val yi = poly[i + 1]
    val xj = poly[j]
    val yj = poly[j + 1]
    if ((yi > y) != (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    j = i
    i += 2
  }
  return inside
}

private val SAMPLES = doubleArrayOf(0.25, 0.75)

/**
 * A mask that keeps the photo inside `shape`, a square `side` pixels wide
 * centred on (cx, cy). Each pixel is sampled four times, for a smooth edge.
 */
fun shapeMask(w: Int, h: Int, shape: Shape, cx: Double, cy: Double, side: Double): ByteArray {
  val mask = ByteArray(w * h)
  val half = side / 2
  val x0 = max(0, floor(cx - half).toInt())
  val x1 = min(w - 1, ceil(cx + half).toInt())
  val y0 = max(0, floor(cy - half).toInt())
  val y1 = min(h - 1, ceil(cy + half).toInt())
  for (y in y0..y1) {
    for (x in x0..x1) {
      var hits = 0
      for (oy in SAMPLES) {
        for (ox in SAMPLES) {
          if (insideShape(shape, (x + ox - cx) / half, (y + oy - cy) / half)) hits++
        }
      }
      mask[y * w + x] = jsRound((hits * 255) / 4.0).toByte()
    }
  }
  return mask
}

class Place(val cx: Double, val cy: Double, val side: Double)

/**
 * Where a shape goes on a photo: on what's kept if anything is (a face,
 * a pet), a little bigger than it, and inside the photo.
 */
fun shapePlace(w: Int, h: Int, kept: Box?): Place {
  val most = min(w, h).toDouble()
  if (kept == null) return Place(w / 2.0, h / 2.0, most)
  val side = min(most, max(most * 0.5, max(kept.w, kept.h) * 1.08))
  val half = side / 2
  val cx = min(w - half, max(half, kept.x + kept.w / 2.0))
  val cy = min(h - half, max(half, kept.y + kept.h / 2.0))
  return Place(cx, cy, side)
}

/** The box around what a mask keeps (anything over `threshold`), or null when it keeps nothing. */
fun maskBox(mask: ByteArray, w: Int, h: Int, threshold: Int = 8): Box? {
  var x0 = w
  var y0 = h
  var x1 = -1
  var y1 = -1
  for (y in 0 until h) {
    val row = y * w
    for (x in 0 until w) {
      if ((mask[row + x].toInt() and 0xFF) <= threshold) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return if (x1 < 0) null else Box(x0, y0, x1 - x0 + 1, y1 - y0 + 1)
}

/** The box around an image's pixels that show (alpha over `threshold`), or null when it's empty. */
fun alphaBox(px: IntArray, w: Int, h: Int, threshold: Int = 8): Box? {
  var x0 = w
  var y0 = h
  var x1 = -1
  var y1 = -1
  for (y in 0 until h) {
    for (x in 0 until w) {
      if (alpha(px[y * w + x]) <= threshold) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
  }
  return if (x1 < 0) null else Box(x0, y0, x1 - x0 + 1, y1 - y0 + 1)
}

/** The photo with the mask as its alpha: the cut-out. */
fun applyMask(px: IntArray, mask: ByteArray, out: IntArray) {
  for (p in mask.indices) {
    val c = px[p]
    out[p] = argb(jsRound((alpha(c) * (mask[p].toInt() and 0xFF)) / 255.0), red(c), green(c), blue(c))
  }
}

private const val FAR = 1e20

/** The squared distance along one line, by the lower envelope of a parabola at each point: `f` in, `d` out. */
private fun distance1d(f: DoubleArray, n: Int, d: DoubleArray, v: IntArray, z: DoubleArray) {
  var k = 0
  v[0] = 0
  z[0] = Double.NEGATIVE_INFINITY
  z[1] = Double.POSITIVE_INFINITY
  for (q in 1 until n) {
    var s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = Double.POSITIVE_INFINITY
  }
  k = 0
  for (q in 0 until n) {
    while (z[k + 1] < q) k++
    val dq = (q - v[k]).toDouble()
    d[q] = dq * dq + f[v[k]]
  }
}

/** How far each pixel is from the nearest one that shows (alpha at least half), in pixels. */
fun distanceField(px: IntArray, w: Int, h: Int): DoubleArray {
  val grid = DoubleArray(w * h)
  for (p in 0 until w * h) grid[p] = if (alpha(px[p]) >= 128) 0.0 else FAR
  val most = max(w, h)
  val f = DoubleArray(most)
  val d = DoubleArray(most)
  val v = IntArray(most)
  val z = DoubleArray(most + 1)
  for (x in 0 until w) {
    for (y in 0 until h) f[y] = grid[y * w + x]
    distance1d(f, h, d, v, z)
    for (y in 0 until h) grid[y * w + x] = d[y]
  }
  for (y in 0 until h) {
    for (x in 0 until w) f[x] = grid[y * w + x]
    distance1d(f, w, d, v, z)
    for (x in 0 until w) grid[y * w + x] = sqrt(d[x])
  }
  return grid
}

/**
 * The die-cut outline, in place: a band `radius` pixels wide in `colour`
 * all round what shows, under it, with a smooth edge. No radius, no band.
 */
fun outline(px: IntArray, w: Int, h: Int, radius: Double, colour: IntArray) {
  if (!(radius > 0)) return
  val dist = distanceField(px, w, h)
  val cr = colour[0]
  val cg = colour[1]
  val cb = colour[2]
  for (p in 0 until w * h) {
    val band = max(0.0, min(1.0, radius + 0.5 - dist[p]))
    if (band <= 0) continue
    val c = px[p]
    val a = alpha(c) / 255.0
    // The sticker over the band.
    val outA = a + band * (1 - a)
    if (outA <= 0) continue
    px[p] = argb(
      jsRound(outA * 255),
      jsRound((red(c) * a + cr * band * (1 - a)) / outA),
      jsRound((green(c) * a + cg * band * (1 - a)) / outA),
      jsRound((blue(c) * a + cb * band * (1 - a)) / outA),
    )
  }
}

private val HEX = Regex("#([0-9a-fA-F]{6})")

/** "#FFFFFF" as [255, 255, 255]; null when it isn't a colour like that. */
fun hexColour(hex: String): IntArray? {
  val m = HEX.matchEntire(hex) ?: return null
  val v = m.groupValues[1].toInt(16)
  return intArrayOf((v shr 16) and 255, (v shr 8) and 255, v and 255)
}

/**
 * Where a trimmed sticker goes on its square: the box scaled to fit inside
 * the square less `pad` each side, centred.
 */
fun fitBox(box: Box, side: Int, pad: Double): Box {
  val room = side - pad * 2
  val scale = min(room / box.w, room / box.h)
  val w = max(1, jsRound(box.w * scale))
  val h = max(1, jsRound(box.h * scale))
  return Box(jsRound((side - w) / 2.0), jsRound((side - h) / 2.0), w, h)
}
