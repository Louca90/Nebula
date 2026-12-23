package expo.modules.pearnative

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Le dégradé liquide à grain des planches, calculé en direct (voir NebulaLiquidView).
class NebulaLiquidModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NebulaLiquid")

    View(NebulaLiquidView::class) {
      Prop("progress") { view: NebulaLiquidView, value: Double -> view.setProgress(value) }
      Prop("mode") { view: NebulaLiquidView, value: Int -> view.setMode(value) }
      Prop("radius") { view: NebulaLiquidView, value: Double -> view.setRadius(value) }
      Prop("inner") { view: NebulaLiquidView, value: Double -> view.setInner(value) }
      Prop("seed") { view: NebulaLiquidView, value: Double -> view.setSeed(value) }
      Prop("still") { view: NebulaLiquidView, value: Boolean -> view.setStill(value) }
      Prop("palette") { view: NebulaLiquidView, value: List<Double> -> view.setPalette(value) }
      Prop("unit") { view: NebulaLiquidView, value: Double -> view.setUnit(value) }
      Prop("text") { view: NebulaLiquidView, value: String -> view.setText(value) }
      Prop("lift") { view: NebulaLiquidView, value: Double -> view.setLift(value) }
      OnViewDestroys { view: NebulaLiquidView -> view.release() }
    }
  }
}
