package expo.modules.pearnative

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// La lumière unique de Nébula (voir NebulaLightView).
class NebulaLightModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NebulaLight")

    View(NebulaLightView::class) {
      Prop("arcs") { view: NebulaLightView, value: List<Double> -> view.setArcs(value) }
      Prop("colors") { view: NebulaLightView, value: List<Double> -> view.setColors(value) }
      Prop("idle") { view: NebulaLightView, value: List<Double> -> view.setIdle(value) }
      Prop("glint") { view: NebulaLightView, value: List<Double> -> view.setGlint(value) }
      Prop("center") { view: NebulaLightView, value: List<Double> -> view.setCenter(value) }
      Prop("speed") { view: NebulaLightView, value: Double -> view.setSpeed(value) }
      Prop("energy") { view: NebulaLightView, value: Double -> view.setEnergy(value) }
      Prop("level") { view: NebulaLightView, value: Double -> view.setLevel(value) }
      Prop("dose") { view: NebulaLightView, value: Double -> view.setDose(value) }
      Prop("still") { view: NebulaLightView, value: Boolean -> view.setStill(value) }
      Prop("paused") { view: NebulaLightView, value: Boolean -> view.setPaused(value) }
      AsyncFunction("jump") { view: NebulaLightView, arcs: List<Double> -> view.jump(arcs) }
      AsyncFunction("ripple") { view: NebulaLightView, seconds: Double, width: Double, strength: Double, gift: Double -> view.ripple(seconds, width, strength, gift) }
      OnViewDestroys { view: NebulaLightView -> view.release() }
    }
  }
}
