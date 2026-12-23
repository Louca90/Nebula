package expo.modules.pearnative

import android.graphics.SurfaceTexture
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES20
import android.util.Log
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.min

// Un seul fil de dessin et un seul accès à la carte graphique pour toutes les lumières et tous les boutons.
//
// Avant, chaque vue ouvrait le sien. Avec une dizaine de bulles et de boutons, plus la page gardée dessous, Android
// finissait par tout refuser d'un coup : fond noir et boutons vides. Ici, chaque vue prend une place (Seat) ; le fil
// passe de l'une à l'autre une trentaine de fois par seconde et ne dessine que celles qui se voient. Si la carte
// graphique lâche, tout est refait à neuf, pour tout le monde à la fois.
object NebulaGl {
  interface Guest {
    val shader: String

    // Une image est-elle utile maintenant ? frames : celles déjà dessinées à cette place.
    fun due(now: Long, frames: Int): Boolean

    // Faux : l'image est perdue, tout est à refaire.
    fun paint(program: Program, width: Int, height: Int, now: Long): Boolean
  }

  class Seat(val surface: SurfaceTexture, val guest: Guest) {
    // Une image dessinée qu'Android n'a pas encore affichée : inutile d'en empiler une autre.
    @Volatile var waiting = false
    @Volatile internal var gone = false
    internal var window: EGLSurface? = null
    internal var frames = 0
    internal var drawn = 0L
    internal var failures = 0
    internal var retryAt = 0L
  }

  class Program(val id: Int) {
    private val places = HashMap<String, Int>()

    fun at(name: String) = places.getOrPut(name) { GLES20.glGetUniformLocation(id, name) }
  }

  private val lock = Object()
  private val seats = ArrayList<Seat>()
  private var thread: Thread? = null

  fun enter(surface: SurfaceTexture, guest: Guest): Seat {
    val seat = Seat(surface, guest)
    synchronized(lock) {
      seats.add(seat)
      if (thread == null) thread = Thread(::work, TAG).also { it.start() }
      lock.notifyAll()
    }
    return seat
  }

  // La surface est rendue par le fil de dessin, une fois qu'il ne s'en sert plus : l'écran n'attend jamais.
  fun leave(seat: Seat) {
    synchronized(lock) {
      seat.gone = true
      lock.notifyAll()
    }
  }

  private fun work() {
    var failures = 0
    while (true) {
      val began = System.nanoTime()
      var empty = false
      try {
        val room = Room()
        try {
          empty = serve(room)
        } finally {
          room.close()
        }
      } catch (e: Exception) {
        Log.w(TAG, "dessin", e)
      }
      sweep()
      if (empty) {
        synchronized(lock) {
          if (seats.isEmpty()) {
            thread = null
            return
          }
        }
        continue
      }
      failures = if (System.nanoTime() - began > CALM_NS) 1 else min(failures + 1, MAX_WAITS)
      Log.w(TAG, "tout refaire ($failures)")
      Thread.sleep(RETRY_MS * failures)
    }
  }

  private fun everyone() = synchronized(lock) { seats.toList() }

  private fun sweep() {
    for (seat in everyone()) if (seat.gone) free(seat)
  }

  private fun free(seat: Seat) {
    synchronized(lock) { seats.remove(seat) }
    seat.surface.release()
  }

  // Vrai : plus personne à dessiner. Faux : la carte graphique a lâché.
  private fun serve(room: Room): Boolean {
    var alone = 0L
    while (true) {
      val now = System.nanoTime()
      val current = everyone()
      for (seat in current) {
        if (seat.gone) {
          room.drop(seat)
          free(seat)
          continue
        }
        if (now < seat.retryAt || (seat.waiting && now - seat.drawn < LATE_NS)) continue
        if (!seat.guest.due(now, seat.frames)) continue
        if (!room.draw(seat, now)) return false
      }
      if (current.isNotEmpty()) alone = 0L
      else if (alone == 0L) alone = now
      else if (now - alone > IDLE_NS) return true
      val rest = FRAME_MS - (System.nanoTime() - now) / 1_000_000L
      if (rest > 0) Thread.sleep(rest)
    }
  }

  // L'accès à la carte graphique, et les fenêtres où l'on dessine.
  private class Room {
    private val display: EGLDisplay = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    private val config: EGLConfig
    private val context: EGLContext
    // Les shaders déjà préparés, communs à toutes les vues.
    private val programs = HashMap<String, Program>()
    private val size = IntArray(1)
    private var ready = false

    init {
      val version = IntArray(2)
      check(display != EGL14.EGL_NO_DISPLAY && EGL14.eglInitialize(display, version, 0, version, 1)) { "écran ${EGL14.eglGetError()}" }
      config = choose()
      context = EGL14.eglCreateContext(display, config, EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
      check(context != EGL14.EGL_NO_CONTEXT) { "contexte ${EGL14.eglGetError()}" }
    }

    // Huit bits par couleur : Android met en premier des formats plus lourds.
    private fun choose(): EGLConfig {
      val wanted = intArrayOf(EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_ALPHA_SIZE, 8, EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_NONE)
      val found = arrayOfNulls<EGLConfig>(64)
      val count = IntArray(1)
      EGL14.eglChooseConfig(display, wanted, 0, found, 0, found.size, count, 0)
      val all = found.take(count[0]).filterNotNull()
      return all.firstOrNull { plain(it) } ?: all.firstOrNull() ?: error("format ${EGL14.eglGetError()}")
    }

    private fun plain(config: EGLConfig) = intArrayOf(EGL14.EGL_RED_SIZE, EGL14.EGL_GREEN_SIZE, EGL14.EGL_BLUE_SIZE).all { EGL14.eglGetConfigAttrib(display, config, it, size, 0) && size[0] == 8 }

    // Faux : la carte graphique a lâché. Une place seule en panne est réessayée plus tard, sans gêner les autres.
    fun draw(seat: Seat, now: Long): Boolean {
      val window = seat.window ?: open(seat, now) ?: return true
      if (!EGL14.eglMakeCurrent(display, window, window, context)) return failed(seat, now)
      if (seat.frames == 0) EGL14.eglSwapInterval(display, 0)
      if (!ready) prepare()
      EGL14.eglQuerySurface(display, window, EGL14.EGL_WIDTH, size, 0)
      val width = size[0]
      EGL14.eglQuerySurface(display, window, EGL14.EGL_HEIGHT, size, 0)
      val height = size[0]
      if (width <= 0 || height <= 0) return true
      val program = programs[seat.guest.shader] ?: build(seat.guest.shader)?.also { programs[seat.guest.shader] = it }
      // Un shader refusé ne prive que cette vue : dessous, sa couleur unie ou l'image de secours reste.
      if (program == null) return failed(seat, now)
      GLES20.glUseProgram(program.id)
      GLES20.glViewport(0, 0, width, height)
      if (!seat.guest.paint(program, width, height, now)) {
        Log.w(TAG, "image perdue ${GLES20.glGetError()}")
        return false
      }
      val error = GLES20.glGetError()
      if (error == GLES20.GL_OUT_OF_MEMORY || error == CONTEXT_LOST) {
        Log.w(TAG, "carte graphique $error")
        return false
      }
      seat.waiting = true
      seat.drawn = now
      if (!EGL14.eglSwapBuffers(display, window)) return failed(seat, now)
      seat.frames++
      seat.failures = 0
      return true
    }

    // Le même triangle, qui couvre tout, pour tous les shaders.
    private fun prepare() {
      val corners = ByteBuffer.allocateDirect(6 * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
      corners.put(floatArrayOf(-1f, -1f, 3f, -1f, -1f, 3f)).position(0)
      val buffer = IntArray(1)
      GLES20.glGenBuffers(1, buffer, 0)
      GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, buffer[0])
      GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, 6 * 4, corners, GLES20.GL_STATIC_DRAW)
      GLES20.glEnableVertexAttribArray(0)
      GLES20.glVertexAttribPointer(0, 2, GLES20.GL_FLOAT, false, 0, 0)
      ready = true
    }

    private fun open(seat: Seat, now: Long): EGLSurface? {
      val window = EGL14.eglCreateWindowSurface(display, config, seat.surface, intArrayOf(EGL14.EGL_NONE), 0)
      if (window == null || window == EGL14.EGL_NO_SURFACE) {
        failed(seat, now)
        return null
      }
      seat.window = window
      seat.frames = 0
      return window
    }

    private fun failed(seat: Seat, now: Long): Boolean {
      val error = EGL14.eglGetError()
      drop(seat)
      seat.failures = min(seat.failures + 1, MAX_WAITS)
      seat.retryAt = now + RETRY_MS * 1_000_000L * seat.failures
      if (!seat.gone) Log.w(TAG, "place $error")
      return error != EGL14.EGL_CONTEXT_LOST
    }

    fun drop(seat: Seat) {
      val window = seat.window ?: return
      seat.window = null
      seat.waiting = false
      EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      EGL14.eglDestroySurface(display, window)
    }

    fun close() {
      for (seat in everyone()) drop(seat)
      EGL14.eglMakeCurrent(display, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      EGL14.eglDestroyContext(display, context)
      EGL14.eglReleaseThread()
    }
  }

  private fun build(fragment: String): Program? {
    val vertex = compile(GLES20.GL_VERTEX_SHADER, VERTEX) ?: return null
    val body = compile(GLES20.GL_FRAGMENT_SHADER, fragment) ?: return null
    val id = GLES20.glCreateProgram()
    GLES20.glAttachShader(id, vertex)
    GLES20.glAttachShader(id, body)
    GLES20.glBindAttribLocation(id, 0, "a")
    GLES20.glLinkProgram(id)
    val linked = IntArray(1)
    GLES20.glGetProgramiv(id, GLES20.GL_LINK_STATUS, linked, 0)
    GLES20.glDeleteShader(vertex)
    GLES20.glDeleteShader(body)
    if (linked[0] != 0) return Program(id)
    Log.w(TAG, "liaison : " + GLES20.glGetProgramInfoLog(id))
    GLES20.glDeleteProgram(id)
    return null
  }

  private fun compile(type: Int, source: String): Int? {
    val shader = GLES20.glCreateShader(type)
    GLES20.glShaderSource(shader, source)
    GLES20.glCompileShader(shader)
    val ok = IntArray(1)
    GLES20.glGetShaderiv(shader, GLES20.GL_COMPILE_STATUS, ok, 0)
    if (ok[0] != 0) return shader
    Log.w(TAG, "shader : " + GLES20.glGetShaderInfoLog(shader))
    GLES20.glDeleteShader(shader)
    return null
  }

  private const val TAG = "NebulaGl"
  private const val FRAME_MS = 33L
  private const val RETRY_MS = 300L
  private const val MAX_WAITS = 20
  private const val CONTEXT_LOST = 0x0507
  // Une image qu'Android n'a pas prise au bout de ce temps : on en redessine une, la première a pu se perdre.
  private const val LATE_NS = 400_000_000L
  private const val CALM_NS = 10_000_000_000L
  // Plus personne depuis ce temps : le fil s'arrête et rend tout.
  private const val IDLE_NS = 2_000_000_000L
  private const val VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}"
}
