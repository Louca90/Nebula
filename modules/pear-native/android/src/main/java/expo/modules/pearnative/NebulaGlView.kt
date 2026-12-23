package expo.modules.pearnative

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.SurfaceTexture
import android.view.TextureView
import android.view.View
import android.view.ViewTreeObserver
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView

// Une vue dessinée par la carte graphique (la lumière du fond, les boutons, les lueurs) : sa surface, et quand la
// redessiner. Le dessin lui-même passe par le fil commun, NebulaGl.
//
// En quittant l'app, la surface est rendue à Android ; au retour, elle est refaite à neuf. Une vue cachée (page du
// dessous, hors de l'écran) ne dessine pas.
@SuppressLint("ViewConstructor")
abstract class NebulaGlView(context: Context, appContext: AppContext) : ExpoView(context, appContext), NebulaGl.Guest {
  protected val density = resources.displayMetrics.density
  private var texture: TextureView? = null
  private var seat: NebulaGl.Seat? = null

  // Animations réduites : une image fixe.
  @Volatile var still = false
    set(value) {
      field = value
      stale = true
    }
  // Un réglage a changé : une vue au repos se redessine.
  @Volatile protected var stale = true
  @Volatile private var inView = true
  @Volatile private var birth = 0L
  // La place a changé de taille : le nouveau format n'arrive qu'à l'image d'après, il faut redessiner plusieurs fois.
  @Volatile private var settling = 0
  private var drawn = 0L
  private val corner = IntArray(2)

  // La vue couvre tout ce qu'il y a dessous.
  protected abstract val solid: Boolean
  // L'image est calculée à cette part de sa taille réelle.
  protected open val shrink = 1f

  // Rien ne bouge en ce moment : une image de temps en temps suffit. Sur le fil de dessin.
  protected abstract fun resting(now: Long): Boolean

  protected abstract fun draw(program: NebulaGl.Program, width: Int, height: Int, now: Long): Boolean

  // Sa première image est à l'écran.
  protected open fun arrived(view: TextureView) = Unit

  protected open fun prepare(view: TextureView) = Unit

  override fun due(now: Long, frames: Int): Boolean {
    if (frames > 0 && !inView) return false
    if (!resting(now)) return true
    if (stale) return true
    if (settling > 0) {
      settling--
      return true
    }
    // Au repos, une image seule peut se perdre : on dessine sans s'arrêter au début, puis de temps en temps.
    return now - birth < FRESH_NS || now - drawn > BEAT_NS
  }

  override fun paint(program: NebulaGl.Program, width: Int, height: Int, now: Long): Boolean {
    stale = false
    drawn = now
    return draw(program, width, height, now)
  }

  // Avant chaque image de l'app : cette vue se voit-elle ?
  private val watch = ViewTreeObserver.OnPreDrawListener {
    val seen = seen()
    if (seen && !inView) stale = true
    inView = seen
    true
  }
  private var watched: ViewTreeObserver? = null

  private fun seen(): Boolean {
    if (width == 0 || height == 0) return false
    var view: View? = this
    while (view != null) {
      if (view.visibility != VISIBLE || view.alpha < 0.01f) return false
      view = view.parent as? View
    }
    getLocationInWindow(corner)
    val root = rootView
    return corner[0] < root.width && corner[1] < root.height && corner[0] + width > 0 && corner[1] + height > 0
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    watched = viewTreeObserver.also { it.addOnPreDrawListener(watch) }
  }

  override fun onDetachedFromWindow() {
    (watched?.takeIf { it.isAlive } ?: viewTreeObserver).removeOnPreDrawListener(watch)
    watched = null
    super.onDetachedFromWindow()
  }

  override fun onWindowVisibilityChanged(visibility: Int) {
    super.onWindowVisibilityChanged(visibility)
    if (visibility == View.VISIBLE) mount() else unmount()
  }

  open fun release() = unmount()

  private fun mount() {
    if (texture != null) return
    val view = TextureView(context)
    texture = view
    view.isOpaque = solid
    prepare(view)
    var first = true
    view.surfaceTextureListener = object : TextureView.SurfaceTextureListener {
      override fun onSurfaceTextureAvailable(surface: SurfaceTexture, width: Int, height: Int) {
        resize(surface, width, height)
        birth = System.nanoTime()
        stale = true
        seat = NebulaGl.enter(surface, this@NebulaGlView)
      }

      override fun onSurfaceTextureSizeChanged(surface: SurfaceTexture, width: Int, height: Int) {
        resize(surface, width, height)
        settling = SETTLE_FRAMES
      }

      // Faux : c'est le fil de dessin qui rend la surface, quand il a fini avec elle.
      override fun onSurfaceTextureDestroyed(surface: SurfaceTexture): Boolean {
        val left = seat ?: return true
        seat = null
        NebulaGl.leave(left)
        return false
      }

      override fun onSurfaceTextureUpdated(surface: SurfaceTexture) {
        seat?.waiting = false
        if (!first) return
        first = false
        arrived(view)
      }
    }
    addView(view)
    // React Native ne replace pas les vues ajoutées après coup.
    if (width > 0 && height > 0) place(view, width, height)
  }

  private fun unmount() {
    val view = texture ?: return
    texture = null
    view.animate().cancel()
    removeView(view)
  }

  protected fun showing(view: TextureView) = texture === view

  private fun resize(surface: SurfaceTexture, width: Int, height: Int) {
    if (shrink < 1f) surface.setDefaultBufferSize((width * shrink).toInt().coerceAtLeast(1), (height * shrink).toInt().coerceAtLeast(1))
  }

  private fun place(view: TextureView, w: Int, h: Int) {
    view.measure(MeasureSpec.makeMeasureSpec(w, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(h, MeasureSpec.EXACTLY))
    view.layout(0, 0, w, h)
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    texture?.let { place(it, right - left, bottom - top) }
  }

  private companion object {
    const val SETTLE_FRAMES = 4
    const val FRESH_NS = 3_000_000_000L
    const val BEAT_NS = 2_000_000_000L
  }
}
