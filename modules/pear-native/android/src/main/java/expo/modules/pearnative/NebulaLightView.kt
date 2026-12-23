package expo.modules.pearnative

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Rect
import android.opengl.GLES20
import android.os.PowerManager
import android.view.TextureView
import expo.modules.kotlin.AppContext
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

// La lumière unique de Nébula (planche « Une seule lumière pour toute l'app »).
//
// Une lumière est un arc, décrit par huit nombres : place (x, y, en largeurs d'écran), angle de sa normale
// (en degrés), courbure (0 : une bande, petite : un horizon, grande : un anneau), épaisseur dehors et dedans,
// longueur, force. Passer d'un écran à l'autre revient à aller d'un jeu de nombres à un autre : la lumière
// glisse et change de forme, sans jamais couper. Il y en a deux (la tienne, la sienne), et jusqu'à douze
// anneaux fins (les pensées envoyées).
//
// Tout ce qui bouge en continu (respiration, reflet, anneaux) est calculé ici, sur le fil de dessin (NebulaGl) :
// aucun échange avec JavaScript. idle décrit la respiration, six nombres par mouvement : voir breathe().
//
// Rien n'est dessiné quand la vue est cachée ou en pause ; en économie de batterie ou avec les animations
// réduites, seulement quand quelque chose change.
//
// L'écran n'est jamais noir : dessous, il y a toujours une petite image de la même lumière, calculée sans la carte
// graphique (sketch). Elle se voit le temps que la vraie arrive, au premier lancement comme au retour dans l'app.
@SuppressLint("ViewConstructor")
class NebulaLightView(context: Context, appContext: AppContext) : NebulaGlView(context, appContext) {
  override val shader = FRAGMENT
  override val solid = true
  // L'image est calculée un peu plus petite que l'écran (1,5 point par point au plus), comme sur la planche.
  override val shrink = min(1f, MAX_DENSITY / density)
  private val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager

  @Volatile private var arcs = FloatArray(ARCS)
  @Volatile private var colors = FloatArray(COLORS)
  @Volatile private var idle = FloatArray(0)
  @Volatile private var glint = FloatArray(GLINT)
  @Volatile private var speed = 0.085f
  @Volatile private var energy = 0f
  @Volatile private var level = 0f
  @Volatile private var dose = 1f
  // Le point d'où partent les anneaux (le lys), en largeurs d'écran.
  @Volatile private var centerX = 0.5f
  @Volatile private var centerY = 0.777f
  @Volatile private var paused = false
  // Le début de la respiration en cours : une rotation part de là, jamais d'un angle au hasard.
  @Volatile private var idleSince = System.nanoTime()
  @Volatile private var glintSince = System.nanoTime()
  private val lock = Any()
  private var jumpTo: FloatArray? = null
  private val born = ArrayList<Ripple>()

  // Un anneau fin : durée, épaisseur, force, et ce qu'il ajoute à l'autre lumière en arrivant.
  private class Ripple(val at: Long, val seconds: Float, val width: Float, val strength: Float, val gift: Float) {
    var given = false
  }

  // Ce qui est à l'écran, sur le fil de dessin seulement. Gardé d'une surface à l'autre : au retour dans l'app, la
  // lumière reprend où elle en était.
  private val shown = FloatArray(ARCS)
  private val wanted = FloatArray(ARCS)
  private val tint = FloatArray(COLORS)
  private val rings = FloatArray(RIPPLES * 4)
  private var started = false
  private var moving = true
  private var last = System.nanoTime()
  private var saving = false
  private var checked = 0L
  private var frames = 0
  private val pixel = ByteBuffer.allocateDirect(4)
  private var push = 0f
  private var gift = 0f
  private var shine = 0f
  private var calm = 0f
  private var voice = 0f
  private var ringCount = 0

  // L'image de secours, dessinée sous la vraie.
  private var under: Bitmap? = null
  private val frame = Rect()
  private val smooth = Paint(Paint.FILTER_BITMAP_FLAG)
  private var asked = false

  init {
    setWillNotDraw(false)
  }

  override fun onDraw(canvas: Canvas) {
    super.onDraw(canvas)
    val image = under ?: return
    frame.set(0, 0, width, height)
    canvas.drawBitmap(image, null, frame, smooth)
  }

  override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
    super.onSizeChanged(w, h, oldw, oldh)
    sketch()
  }

  // Arrivent ensemble : les nombres et les couleurs d'une page, puis une seule image.
  private fun sketch() {
    if (asked) return
    asked = true
    post {
      asked = false
      if (width == 0 || height == 0) return@post
      val tall = (SKETCH.toFloat() * height / width).toInt().coerceIn(1, SKETCH * 4)
      val places = arcs
      val dyes = colors
      sketcher.execute {
        val image = sketchOf(places, dyes, tall)
        post {
          if (places !== arcs || dyes !== colors) return@post
          under = image
          invalidate()
        }
      }
    }
  }

  // La vraie lumière arrive en fondu sur l'image de secours.
  override fun prepare(view: TextureView) {
    // Presque invisible jusqu'à sa première image (tout à fait invisible, Android pourrait ne pas la dessiner).
    view.alpha = HIDDEN
  }

  override fun arrived(view: TextureView) {
    if (still) view.alpha = 1f
    else view.animate().alpha(1f).duration = DAWN_MS
  }

  // Un nombre impossible (une mesure pas encore prête) resterait collé à l'image : il est ignoré.
  private fun sound(value: List<Double>) = value.all { it.isFinite() }

  fun setArcs(value: List<Double>) {
    if (value.size != ARCS || !sound(value)) return
    arcs = FloatArray(ARCS) { value[it].toFloat() }
    stale = true
    sketch()
  }

  fun setColors(value: List<Double>) {
    if (value.size != COLORS || !sound(value)) return
    colors = FloatArray(COLORS) { value[it].toFloat() }
    stale = true
    sketch()
  }

  fun setIdle(value: List<Double>) {
    val next = if (value.size % STEP == 0 && sound(value)) FloatArray(value.size) { value[it].toFloat() } else FloatArray(0)
    if (next.contentEquals(idle)) return
    idle = next
    idleSince = System.nanoTime()
    stale = true
  }

  fun setGlint(value: List<Double>) {
    val next = if (value.size == GLINT && sound(value)) FloatArray(GLINT) { value[it].toFloat() } else FloatArray(GLINT)
    if (next.contentEquals(glint)) return
    glint = next
    glintSince = System.nanoTime()
    stale = true
  }

  fun setSpeed(value: Double) {
    if (value.isFinite()) speed = value.toFloat().coerceIn(0.01f, 1f)
  }

  fun setEnergy(value: Double) {
    if (!value.isFinite()) return
    energy = value.toFloat().coerceIn(0f, 1f)
    stale = true
  }

  fun setLevel(value: Double) {
    if (!value.isFinite()) return
    level = value.toFloat().coerceIn(0f, 1f)
    stale = true
  }

  fun setCenter(value: List<Double>) {
    if (value.size != 2 || !sound(value)) return
    centerX = value[0].toFloat()
    centerY = value[1].toFloat()
  }

  fun setDose(value: Double) {
    if (value.isFinite()) dose = value.toFloat()
    stale = true
  }

  fun setPaused(value: Boolean) {
    paused = value
    if (!value) stale = true
  }

  // La lumière est tout de suite là (un anneau qui naît sous le doigt), puis repart vers sa place.
  fun jump(value: List<Double>) {
    if (value.size != ARCS || !sound(value)) return
    synchronized(lock) { jumpTo = FloatArray(ARCS) { value[it].toFloat() } }
    stale = true
  }

  fun ripple(seconds: Double, width: Double, strength: Double, gift: Double) {
    synchronized(lock) {
      if (born.size >= RIPPLES) born.removeAt(0)
      born.add(Ripple(System.nanoTime(), seconds.toFloat().coerceAtLeast(0.2f), width.toFloat(), strength.toFloat(), gift.toFloat()))
    }
    stale = true
  }

  override fun due(now: Long, frames: Int) = !paused && super.due(now, frames)

  private fun quiet(now: Long): Boolean {
    if (now - checked > POWER_CHECK_NS) {
      checked = now
      saving = power?.isPowerSaveMode == true
    }
    return still || saving
  }

  override fun resting(now: Long) = quiet(now) && !moving

  // Une part de chemin par trentième de seconde, quel que soit le rythme réel des images.
  private fun ease(part: Float, ticks: Float) = 1f - (1f - part).pow(ticks)

  override fun draw(program: NebulaGl.Program, width: Int, height: Int, now: Long): Boolean {
    val seconds = min(0.4f, (now - last) / 1e9f)
    last = now
    val quiet = quiet(now)
    moving = step(now, seconds, quiet)
    GLES20.glUniform2f(program.at("R"), width.toFloat(), height.toFloat())
    arc(program.at("A1"), program.at("B1"), 0)
    arc(program.at("A2"), program.at("B2"), 8)
    val clock = ((now / 1_000_000L) % LOOP_MS) / 1000f
    val reflet = reflect(now)
    shine += ((if (quiet) 0f else reflet[2]) - shine) * ease(0.16f, seconds * 30f)
    GLES20.glUniform4f(program.at("F1"), reflet[0], reflet[1], shine, calm)
    GLES20.glUniform4fv(program.at("K"), RIPPLES, rings, 0)
    GLES20.glUniform2f(program.at("G"), centerX, centerY)
    GLES20.glUniform1f(program.at("N"), ringCount.toFloat())
    GLES20.glUniform1f(program.at("T"), if (quiet) 3f else clock)
    GLES20.glUniform1f(program.at("V"), dose)
    GLES20.glUniform3fv(program.at("C"), 4, tint, 0)
    GLES20.glUniform3fv(program.at("E"), 4, tint, 12)
    GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, 3)
    // Le fond n'est jamais tout à fait noir : un point à zéro veut dire que l'image est perdue.
    if (frames++ % CHECK_FRAMES != 1) return true
    pixel.clear()
    GLES20.glReadPixels(width / 2, height / 2, 1, 1, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixel)
    return pixel.get(0).toInt() != 0 || pixel.get(1).toInt() != 0 || pixel.get(2).toInt() != 0
  }

  private fun arc(place: Int, body: Int, from: Int) {
    GLES20.glUniform4f(place, shown[from], shown[from + 1], shown[from + 2] * RAD, shown[from + 3])
    GLES20.glUniform4f(body, shown[from + 4], shown[from + 5], shown[from + 6], shown[from + 7])
  }

  // Avance d'un pas : vrai si quelque chose bouge encore.
  private fun step(now: Long, seconds: Float, quiet: Boolean): Boolean {
    val ticks = seconds * 30f
    var moving = false
    if (!settled(push, voice, gift, shine, calm)) {
      push = 0f
      voice = 0f
      gift = 0f
      shine = 0f
      calm = 0f
    }
    if (!settled(*shown) || !settled(*tint)) started = false
    push += (energy - push) * (1f - exp(-seconds / (if (energy > push) 0.22f else 0.8f)))
    voice += (level - voice) * ease(0.3f, ticks)
    gift *= exp(-seconds / 1.1f)
    synchronized(lock) {
      ringCount = 0
      val each = born.iterator()
      while (each.hasNext()) {
        val ring = each.next()
        val age = (now - ring.at) / 1e9f / ring.seconds
        if (age > 0.72f && !ring.given) {
          ring.given = true
          gift = min(1.5f, gift + ring.gift)
        }
        if (age >= 1f || still) {
          each.remove()
          continue
        }
        val i = ringCount * 4
        rings[i] = 0.15f + 0.66f * (1f - (1f - age).pow(1.55f))
        rings[i + 1] = ring.width * (0.55f + 1.35f * age)
        rings[i + 2] = ring.strength * min(1f, age / 0.07f) * (1f - ((age - 0.6f).coerceAtLeast(0f) / 0.4f).pow(2))
        rings[i + 3] = age.coerceAtLeast(0f)
        ringCount++
      }
      jumpTo?.let {
        // 9999 : ce nombre garde sa place (une seule des deux lumières saute).
        for (i in 0 until ARCS) if (it[i] < 9000f) shown[i] = it[i]
        started = true
        jumpTo = null
      }
    }
    if (ringCount > 0) moving = true
    calm += ((if (ringCount > 0 || gift > 0.05f) 1f else 0f) - calm) * ease(0.12f, ticks)
    arcs.copyInto(wanted)
    breathe(now, quiet)
    if (!started) {
      wanted.copyInto(shown)
      colors.copyInto(tint)
      started = true
    }
    val pull = if (still) 1f else ease(speed, ticks)
    for (i in 0 until ARCS) {
      // L'angle prend le plus court chemin.
      if (i == 2 || i == 10) {
        while (shown[i] - wanted[i] > 180f) shown[i] -= 360f
        while (shown[i] - wanted[i] < -180f) shown[i] += 360f
      }
      val gap = wanted[i] - shown[i]
      if (abs(gap) > 0.0008f) moving = true
      shown[i] += gap * pull
    }
    val dye = if (still) 1f else ease(0.09f, ticks)
    for (i in 0 until COLORS) {
      val gap = colors[i] - tint[i]
      if (abs(gap) > 0.004f) moving = true
      tint[i] += gap * dye
    }
    return moving
  }

  private fun settled(vararg values: Float) = values.all { it.isFinite() }

  // La respiration : [nombre visé (0 à 15), genre, ampleur, période, a, b] par mouvement.
  // 0 : s'ajoute en va-et-vient ; 1 : multiplie en va-et-vient ; 2 : une bosse entre a et b secondes ;
  // 3 : tourne (ampleur en degrés par seconde) autour du point (période, a) ; 4 et 5 : suit l'élan des
  // pensées (ajoute, multiplie) ; 6 : ce que les anneaux ont apporté ; 7 et 8 : suit la voix (ajoute, multiplie).
  private fun breathe(now: Long, quiet: Boolean) {
    val t = (now / 1_000_000L) / 1000.0
    val list = idle
    var i = 0
    while (i + STEP <= list.size) {
      val target = list[i].toInt().coerceIn(0, ARCS - 1)
      val size = list[i + 2]
      val period = list[i + 3]
      val x = list[i + 4]
      val y = list[i + 5]
      when (list[i + 1].toInt()) {
        0 -> if (!quiet && period > 0f) wanted[target] += size * wave(t, period, x)
        1 -> if (!quiet && period > 0f) wanted[target] *= 1f + size * wave(t, period, x)
        2 -> if (!quiet && period > 0f) wanted[target] += size * bump((t % period).toFloat(), x, y)
        3 -> if (!quiet) spin(target, size * ((now - idleSince) / 1e9f), period, x)
        4 -> wanted[target] += size * push
        5 -> wanted[target] *= 1f + size * push
        6 -> wanted[target] += size * gift
        7 -> wanted[target] += size * voice
        8 -> wanted[target] *= 1f + size * voice
      }
      i += STEP
    }
  }

  private fun spin(from: Int, degrees: Float, cx: Float, cy: Float) {
    val base = if (from >= 8) 8 else 0
    val turn = degrees % 360f * RAD
    val dx = wanted[base] - cx
    val dy = wanted[base + 1] - cy
    wanted[base] = cx + dx * cos(turn) - dy * sin(turn)
    wanted[base + 1] = cy + dx * sin(turn) + dy * cos(turn)
    wanted[base + 2] += degrees % 360f
  }

  // Le reflet qui court sur la lumière : place, largeur, force.
  // [genre, période, largeur, force, a, b, c, d] ; 1 : passe de a à a + b, visible entre c et d (parts de la
  // période) ; 2 : va et vient de a ; 3 : avance de b par seconde ; 4 : parcourt a en une période, attend b secondes.
  private fun reflect(now: Long): FloatArray {
    val g = glint
    val t = (now / 1_000_000L) / 1000.0
    return when (g[0].toInt()) {
      1 -> {
        val v = ((t % g[1]) / g[1]).toFloat()
        floatArrayOf(g[4] + g[5] * v, g[2], g[3] * bump(v, g[6], g[7]))
      }
      2 -> floatArrayOf(g[4] * wave(t, g[1], 0f), g[2], g[3])
      4 -> {
        // La comète du cycle : elle part d'aujourd'hui au moment où le jour choisi change.
        val v = (((now - glintSince) / 1e9) % (g[1] + g[5]) / g[1]).toFloat()
        floatArrayOf(min(v, 1f) * g[4], g[2], if (v < 1f) g[3] * min(1f, min(v * 6f, (1f - v) * 6f + 0.2f)) else 0f)
      }
      3 -> floatArrayOf(((g[4] + g[5] * (t % 3600.0)) % 100.0).toFloat(), g[2], g[3])
      else -> floatArrayOf(0f, 1f, 0f)
    }
  }

  private fun wave(t: Double, period: Float, phase: Float) = sin((t % period) / period * 2.0 * PI + phase).toFloat()

  private fun bump(v: Float, from: Float, to: Float) = if (v < from || v > to || to <= from) 0f else sin((v - from) / (to - from) * PI.toFloat())

  private companion object {
    const val ARCS = 16
    const val COLORS = 24
    const val STEP = 6
    const val GLINT = 8
    const val RIPPLES = 12
    const val MAX_DENSITY = 1.5f
    // Une image sur 60 (deux secondes) est vérifiée.
    const val CHECK_FRAMES = 60
    const val DAWN_MS = 450L
    const val HIDDEN = 0.01f
    const val LOOP_MS = 600_000L
    const val POWER_CHECK_NS = 2_000_000_000L
    const val RAD = (PI / 180.0).toFloat()
    // La largeur de l'image de secours, en points de cette image.
    const val SKETCH = 72

    val sketcher = Executors.newSingleThreadExecutor { task -> Thread(task, "NebulaSketch").apply { isDaemon = true } }

    // Le même calcul que le shader plus bas, sans grain ni reflet, sur une toute petite image que l'écran étire.
    fun sketchOf(arcs: FloatArray, colors: FloatArray, tall: Int): Bitmap {
      val pixels = IntArray(SKETCH * tall)
      val light = FloatArray(3)
      for (row in 0 until tall) {
        for (column in 0 until SKETCH) {
          light.fill(0f)
          val x = (column + 0.5f) / SKETCH
          val y = (row + 0.5f) / SKETCH
          for (which in 0..1) if (arcs[which * 8 + 7] > 0.001f) lit(arcs, which * 8, colors, which * 12, x, y, light)
          val red = shade(0.043f + light[0] * 0.92f)
          val green = shade(0.043f + light[1] * 0.92f)
          val blue = shade(0.047f + light[2] * 0.92f)
          pixels[row * SKETCH + column] = (0xFF shl 24) or (red shl 16) or (green shl 8) or blue
        }
      }
      return Bitmap.createBitmap(pixels, SKETCH, tall, Bitmap.Config.ARGB_8888).apply { setHasAlpha(false) }
    }

    private fun shade(value: Float) = (value.coerceIn(0f, 1f) * 255f + 0.5f).toInt()

    // li() du shader : la distance à l'arc (d), la place le long de l'arc (l).
    private fun lit(arcs: FloatArray, at: Int, colors: FloatArray, dye: Int, x: Float, y: Float, sum: FloatArray) {
      val angle = arcs[at + 2] * RAD
      val curve = arcs[at + 3]
      val nx = cos(angle)
      val ny = sin(angle)
      val vx = x - arcs[at]
      val vy = y - arcs[at + 1]
      val wx = curve * vx + nx
      val wy = curve * vy + ny
      val size = sqrt(wx * wx + wy * wy)
      val d = (curve * (vx * vx + vy * vy) + 2f * (vx * nx + vy * ny)) / (size + 1f)
      val l = if (abs(curve) < 0.03f) nx * vy - ny * vx else atan2(nx * wy - ny * wx, nx * wx + ny * wy) / curve
      val g = if (d > 0f) d / arcs[at + 4] else -d / arcs[at + 5]
      val e = abs(l) / arcs[at + 6]
      val s = exp(-e * e * e)
      val i = (exp(-g * g) * 0.62f + exp(-abs(g) * 2.6f) * 0.38f) * s * arcs[at + 7]
      val q = 0.5f + 0.5f * (nx * wx + ny * wy) / max(size, 0.0001f)
      val part = ((l / arcs[at + 6] + 0.05f) / 1.05f).coerceIn(0f, 1f)
      val turn = part * part * (3f - 2f * part) * q * q
      val hot = (0.55f * s * exp(-abs(g) * 3f)).coerceIn(0f, 1f)
      for (n in 0..2) {
        val color = colors[dye + 3 + n] + (colors[dye + 9 + n] - colors[dye + 3 + n]) * turn
        sum[n] += (color + (colors[dye + 6 + n] - color) * hot) * i
      }
    }

    // Le shader de la planche (docs/planches/une-lumiere.html), réduit à la lumière du fond.
    // li : un arc ; d est la distance à l'arc, l la place le long de l'arc. Le grain est mêlé à la lumière,
    // et le total est retenu (F1.w) quand beaucoup d'anneaux se superposent, pour ne jamais virer au blanc.
    const val FRAGMENT = """precision highp float;
uniform vec2 R,G;uniform vec4 A1,B1,A2,B2,F1,K[12];uniform float N,T,V;uniform vec3 C[4],E[4];
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
float sm(vec2 p){return n2(p)*.68+n2(p*2.03+vec2(3.1,7.7))*.32;}
vec3 li(vec2 p,vec4 a,vec4 b,vec4 fx,vec3 c1,vec3 c2,vec3 hot,out float i){vec2 n=vec2(cos(a.z),sin(a.z)),v=p-a.xy,w=a.w*v+n;
 float d=(a.w*dot(v,v)+2.*dot(v,n))/(length(w)+1.),l=abs(a.w)<.03?n.x*v.y-n.y*v.x:atan(n.x*w.y-n.y*w.x,dot(n,w))/a.w;
 float g=d>0.?d/b.x:-d/b.y,e=abs(l)/b.z;float s=exp(-e*e*e);float x=exp(-g*g)*.62+exp(-abs(g)*2.6)*.38;float pr=6.2832/max(abs(a.w),.05),dl=mod(l-fx.x+.5*pr,pr)-.5*pr,sp=exp(-dl*dl/(fx.y*fx.y))*fx.z;i=x*(s*b.w+sp*(.35+.65*s));
 float q=.5+.5*dot(n,w)/max(length(w),.0001);vec3 c=mix(c1,c2,smoothstep(-.05,1.,l/b.z)*q*q);return mix(c,hot,clamp((.55*s+.6*sp)*exp(-abs(g)*3.),0.,1.))*i;}
void main(){vec2 f=gl_FragCoord.xy;float gr=h(floor(f)+floor(T*12.)*vec2(17.,31.))-.5;
 vec2 p=vec2(f.x,R.y-f.y)/R.x;p+=(vec2(sm(p*1.5+T*.06),sm(p*1.5+7.-T*.05))-.5)*.05;float i,j;
 vec3 a=li(p,A1,B1,F1,C[1],C[3],C[2],i),b=li(p,A2,B2,vec4(0.,1.,0.,0.),E[1],E[3],E[2],j);
 for(int k=0;k<12;k++){if(float(k)>=N)break;vec4 r=K[k];vec2 v=p-G;float L=length(v),d=L-r.x,g=d>0.?d/(r.y*.5):-d/(r.y*1.7),m=mix(1.,smoothstep(.22+.42*r.w,.8+.2*r.w,.5-.5*v.y/max(L,.001)),smoothstep(.02,.26,r.w)),q=(exp(-g*g)*.6+exp(-g*2.6)*.4)*m*r.z;a+=mix(mix(C[1],C[2],q),mix(E[1],E[2],q*.8),smoothstep(.15,.85,r.w))*q;i+=q;}
 vec3 z=a+b;float x=max(z.r,max(z.g,z.b));if(x>.62){float k=(.62+.3*(1.-exp(-(x-.62)*1.1)))/x;z*=mix(1.,k,F1.w);}
 vec3 c=vec3(.043,.043,.047)+z*.92*V;c+=gr*(.02+z*.3*V+.05*(i+j)*V);
 gl_FragColor=vec4(clamp(c,0.,1.),1.);}"""
  }
}
