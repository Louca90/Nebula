package expo.modules.pearnative

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES20
import android.os.PowerManager
import android.util.Log
import android.view.TextureView
import android.view.View
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

// La lumière unique de Nébula (planche « Une seule lumière pour toute l'app »).
//
// Une lumière est un arc, décrit par huit nombres : place (x, y, en largeurs d'écran), angle de sa normale
// (en degrés), courbure (0 : une bande, petite : un horizon, grande : un anneau), épaisseur dehors et dedans,
// longueur, force. Passer d'un écran à l'autre revient à aller d'un jeu de nombres à un autre : la lumière
// glisse et change de forme, sans jamais couper. Il y en a deux (la tienne, la sienne), et jusqu'à douze
// anneaux fins (les pensées envoyées).
//
// Tout ce qui bouge en continu (respiration, reflet, anneaux) est calculé ici, sur le fil de dessin : aucun
// échange avec JavaScript. idle décrit la respiration, six nombres par mouvement : voir breathe().
//
// Rien n'est dessiné quand la vue est cachée ou en pause ; en économie de batterie ou avec les animations
// réduites, seulement quand quelque chose change.
//
// La lumière ne doit jamais rester noire. En quittant l'app, la surface est rendue à Android ; au retour, tout est
// refait à neuf, comme au premier lancement. Et le fil de dessin se surveille : s'il s'arrête ou si son image
// sort toute noire, il repart de zéro.
@SuppressLint("ViewConstructor")
class NebulaLightView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val density = resources.displayMetrics.density
  // L'image est calculée un peu plus petite que l'écran (1,5 point par point au plus), comme sur la planche.
  private val shrink = min(1f, MAX_DENSITY / density)
  // Refaite à chaque retour dans l'app (voir mount).
  private var texture: TextureView? = null
  private val power = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
  private var renderer: Renderer? = null
  // Les arrêts de suite : on attend un peu plus à chaque fois.
  private var failures = 1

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
  @Volatile private var still = false
  @Volatile private var paused = false
  @Volatile private var stale = true
  // La place a changé de taille : le nouveau format n'arrive qu'à l'image d'après, il faut donc redessiner
  // plusieurs fois de suite, même au repos (sinon la lumière restait étirée à l'ancienne taille).
  @Volatile private var settling = 0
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

  private fun mount() {
    if (texture != null) return
    val view = TextureView(context)
    texture = view
    view.isOpaque = true
    view.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
      override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
        resize(surface, width, height)
        renderer?.finish()
        renderer = Renderer(surface).also { it.start() }
      }

      override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
        resize(surface, width, height)
        settling = SETTLE_FRAMES
      }

      override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
        renderer?.finish()
        renderer = null
        return true
      }

      override fun onSurfaceTextureUpdated(surface: SurfaceTexture) = Unit
    }
    addView(view)
    // React Native ne replace pas les vues ajoutées après coup.
    if (width > 0 && height > 0) place(view, width, height)
  }

  private fun unmount() {
    val view = texture ?: return
    texture = null
    renderer?.finish()
    renderer = null
    removeView(view)
  }

  private fun resize(surface: SurfaceTexture, width: Int, height: Int) {
    surface.setDefaultBufferSize((width * shrink).toInt().coerceAtLeast(1), (height * shrink).toInt().coerceAtLeast(1))
  }

  // Un nombre impossible (une mesure pas encore prête) resterait collé à l'image : il est ignoré.
  private fun sound(value: List<Double>) = value.all { it.isFinite() }

  fun setArcs(value: List<Double>) {
    if (value.size != ARCS || !sound(value)) return
    arcs = FloatArray(ARCS) { value[it].toFloat() }
    stale = true
  }

  fun setColors(value: List<Double>) {
    if (value.size != COLORS || !sound(value)) return
    colors = FloatArray(COLORS) { value[it].toFloat() }
    stale = true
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
    if (value.isFinite()) energy = value.toFloat().coerceIn(0f, 1f)
  }

  fun setLevel(value: Double) {
    if (value.isFinite()) level = value.toFloat().coerceIn(0f, 1f)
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

  fun setStill(value: Boolean) {
    still = value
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

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    failures = 1
    if (visibility == View.VISIBLE) mount() else unmount()
  }

  fun release() = unmount()

  // Le dessin s'est arrêté tout seul (surface reprise par Android, carte graphique) : on repart à neuf.
  private fun restart(from: Renderer) {
    postDelayed({
      if (renderer === from) {
        failures++
        unmount()
        mount()
      }
    }, RESTART_MS * min(failures, MAX_WAITS))
  }

  private fun place(view: TextureView, w: Int, h: Int) {
    view.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
    view.layout(0, 0, w, h)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    texture?.let { place(it, right - left, bottom - top) }
  }

  private inner class Renderer(private val surface: SurfaceTexture) : Thread("NebulaLight") {
    @Volatile private var running = true
    private val shown = FloatArray(ARCS)
    private val wanted = FloatArray(ARCS)
    private val tint = FloatArray(COLORS)
    private val rings = FloatArray(RIPPLES * 4)
    private var started = false
    private val birth = System.nanoTime()
    private var push = 0f
    private var gift = 0f
    private var shine = 0f
    private var calm = 0f
    private var voice = 0f
    private var ringCount = 0

    fun finish() {
      running = false
      try {
        join(500)
      } catch (e: InterruptedException) {
        Log.w("NebulaLight", "arrêt", e)
      }
    }

    override fun run() {
      try {
        work()
      } catch (e: Exception) {
        Log.w("NebulaLight", "dessin", e)
      }
      if (running) restart(this)
    }

    private fun work() {
      val display = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
      if (display == EGL14.EGL_NO_DISPLAY) return
      val version = IntArray(2)
      if (!EGL14.eglInitialize(display, version, 0, version, 1)) return
      val attributes = intArrayOf(
        EGL14.EGL_RED_SIZE, 8,
        EGL14.EGL_GREEN_SIZE, 8,
        EGL14.EGL_BLUE_SIZE, 8,
        EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT,
        EGL14.EGL_NONE,
      )
      val configs = arrayOfNulls<EGLConfig>(1)
      val count = IntArray(1)
      if (!EGL14.eglChooseConfig(display, attributes, 0, configs, 0, 1, count, 0) || count[0] == 0) return
      val config = configs[0] ?: return
      val context = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
      if (context == EGL14.EGL_NO_CONTEXT) return
      val target: EGLSurface = EGL14.eglCreateWindowSurface(display, config, surface, intArrayOf(EGL14.EGL_NONE), 0)
      if (target == EGL14.EGL_NO_SURFACE) {
        EGL14.eglDestroyContext(display, context)
        return
      }
      try {
        EGL14.eglMakeCurrent(display, target, target, context)
        draw(display, target)
      } finally {
        EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
        EGL14.eglDestroySurface(display, target)
        EGL14.eglDestroyContext(display, context)
        EGL14.eglReleaseThread()
      }
    }

    // Une part de chemin par trentième de seconde, quel que soit le rythme réel des images.
    private fun ease(part: Float, ticks: Float) = 1f - (1f - part).pow(ticks)

    private fun draw(display: EGLDisplay, target: EGLSurface) {
      val program = buildProgram() ?: return
      GLES20.glUseProgram(program)
      val vertices: FloatBuffer = ByteBuffer.allocateDirect(6 * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
      vertices.put(floatArrayOf(-1f, -1f, 3f, -1f, -1f, 3f)).position(0)
      val a = GLES20.glGetAttribLocation(program, "a")
      GLES20.glEnableVertexAttribArray(a)
      GLES20.glVertexAttribPointer(a, 2, GLES20.GL_FLOAT, false, 0, vertices)
      val at = listOf("R", "A1", "B1", "A2", "B2", "F1", "K", "G", "N", "T", "V", "C", "E").associateWith { GLES20.glGetUniformLocation(program, it) }
      val size = IntArray(2)
      var last = System.nanoTime()
      var saving = false
      var checked = 0L
      var frames = 0
      var drawn = 0L
      val pixel = ByteBuffer.allocateDirect(4)
      while (running) {
        val now = System.nanoTime()
        val seconds = min(0.4f, (now - last) / 1e9f)
        last = now
        if (paused) {
          sleep(100)
          continue
        }
        if (now - checked > POWER_CHECK_NS) {
          checked = now
          saving = power?.isPowerSaveMode == true
        }
        val quiet = still || saving
        // La lumière monte doucement quand elle vient d'apparaître.
        val dawn = if (still) 1f else min(1f, (now - birth) / DAWN_NS)
        // Au repos, une seule image se perdait au retour dans l'app et la page restait noire : on dessine sans
        // s'arrêter les premières secondes, puis une image de temps en temps.
        val dirty = stale || settling > 0 || dawn < 1f || now - birth < FRESH_NS || now - drawn > BEAT_NS
        stale = false
        if (settling > 0) settling--
        val moving = step(now, seconds, quiet)
        // Au repos sans respiration : rien n'a changé, rien à redessiner.
        if (quiet && !dirty && !moving) {
          sleep(80)
          continue
        }
        EGL14.eglQuerySurface(display, target, EGL14.EGL_WIDTH, size, 0)
        EGL14.eglQuerySurface(display, target, EGL14.EGL_HEIGHT, size, 1)
        if (size[0] > 0 && size[1] > 0) {
          GLES20.glViewport(0, 0, size[0], size[1])
          GLES20.glUniform2f(at.getValue("R"), size[0].toFloat(), size[1].toFloat())
          arc(at.getValue("A1"), at.getValue("B1"), 0)
          arc(at.getValue("A2"), at.getValue("B2"), 8)
          val clock = ((now / 1_000_000L) % LOOP_MS) / 1000f
          val reflet = reflect(now)
          shine += ((if (quiet) 0f else reflet[2]) - shine) * ease(0.16f, seconds * 30f)
          GLES20.glUniform4f(at.getValue("F1"), reflet[0], reflet[1], shine, calm)
          GLES20.glUniform4fv(at.getValue("K"), RIPPLES, rings, 0)
          GLES20.glUniform2f(at.getValue("G"), centerX, centerY)
          GLES20.glUniform1f(at.getValue("N"), ringCount.toFloat())
          GLES20.glUniform1f(at.getValue("T"), if (quiet) 3f else clock)
          GLES20.glUniform1f(at.getValue("V"), dose * dawn * dawn * (3f - 2f * dawn))
          GLES20.glUniform3fv(at.getValue("C"), 4, tint, 0)
          GLES20.glUniform3fv(at.getValue("E"), 4, tint, 12)
          GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, 3)
          // Le fond n'est jamais tout à fait noir : un point à zéro veut dire que l'image est perdue.
          if (frames % CHECK_FRAMES == 1) {
            GLES20.glReadPixels(size[0] / 2, size[1] / 2, 1, 1, GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, pixel)
            if (pixel.get(0).toInt() == 0 && pixel.get(1).toInt() == 0 && pixel.get(2).toInt() == 0) {
              Log.w("NebulaLight", "image noire ${GLES20.glGetError()}")
              break
            }
          }
          frames++
          drawn = now
          if (!EGL14.eglSwapBuffers(display, target)) {
            Log.w("NebulaLight", "image perdue ${EGL14.eglGetError()}")
            break
          }
        }
        val spent = (System.nanoTime() - now) / 1_000_000L
        if (spent < FRAME_MS) sleep(FRAME_MS - spent)
      }
      GLES20.glDeleteProgram(program)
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

    private fun buildProgram(): Int? {
      val vertex = compile(GLES20.GL_VERTEX_SHADER, VERTEX) ?: return null
      val fragment = compile(GLES20.GL_FRAGMENT_SHADER, FRAGMENT) ?: return null
      val program = GLES20.glCreateProgram()
      GLES20.glAttachShader(program, vertex)
      GLES20.glAttachShader(program, fragment)
      GLES20.glLinkProgram(program)
      val linked = IntArray(1)
      GLES20.glGetProgramiv(program, GLES20.GL_LINK_STATUS, linked, 0)
      GLES20.glDeleteShader(vertex)
      GLES20.glDeleteShader(fragment)
      if (linked[0] == 0) {
        Log.w("NebulaLight", "liaison : " + GLES20.glGetProgramInfoLog(program))
        GLES20.glDeleteProgram(program)
        return null
      }
      return program
    }

    private fun compile(type: Int, source: String): Int? {
      val shader = GLES20.glCreateShader(type)
      GLES20.glShaderSource(shader, source)
      GLES20.glCompileShader(shader)
      val ok = IntArray(1)
      GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, ok, 0)
      if (ok[0] == 0) {
        Log.w("NebulaLight", "shader : " + GLES20.glGetShaderInfoLog(shader))
        GLES20.glDeleteShader(shader)
        return null
      }
      return shader
    }
  }

  private companion object {
    const val ARCS = 16
    const val COLORS = 24
    const val STEP = 6
    const val GLINT = 8
    const val RIPPLES = 12
    const val MAX_DENSITY = 1.5f
    const val FRAME_MS = 33L
    const val SETTLE_FRAMES = 4
    const val RESTART_MS = 400L
    const val MAX_WAITS = 20
    // Une image sur 60 (deux secondes) est vérifiée.
    const val CHECK_FRAMES = 60
    const val FRESH_NS = 3_000_000_000L
    const val BEAT_NS = 2_000_000_000L
    const val DAWN_NS = 450_000_000f
    const val LOOP_MS = 600_000L
    const val POWER_CHECK_NS = 2_000_000_000L
    const val RAD = (PI / 180.0).toFloat()

    const val VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"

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
