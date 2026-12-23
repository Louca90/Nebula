package expo.modules.pearnative

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Outline
import android.opengl.GLES20
import android.view.View
import android.view.ViewOutlineProvider
import expo.modules.kotlin.AppContext
import kotlin.math.min

// Le dégradé liquide à grain de la planche « Dégradés vivants » (shader « Interference »), calculé en
// direct sur la carte graphique (OpenGL ES 2, présent sur tous les Android : rien de plus dans l'APK).
// Le shader vient de la planche : le dégradé coule, le grain de film fourmille, et selon le mode :
// - 0, envoi : la lueur liquide naît sur les bords, ondule, et gagne vers le centre au pourcentage
//   (lissé comme sur la planche) ; à 100 % elle remplit tout ;
// - 1, coin irisé : une nappe de couleur tourne dans un coin (attente, compression) ;
// - 2, fond liquide : le dégradé plein ;
// - 3, bouton : le dégradé plus étalé, avec le reflet clair du haut ;
// - 4 à 8, les autres dégradés de la planche « Boutons vivants » : encre, horizon, marbre, tourbillon,
//   éclipse ; 9, liquide sans reflet (fenêtres, onglets, boutons qui changent de forme) ;
// - 10 à 12, la planche « Une seule lumière » : 10, une lueur qui fait le tour du bord, à l'intérieur (bulles,
//   carte, photo) ; 11, un bouton plein qui se remplit avec progress ; 12, une pochette. unit : largeur de la lueur.
// palette : les cinq couleurs (une par type d'action) ; un changement de couleur fond doucement.
// unit : la taille du motif, en points (sinon la hauteur de la vue) : un bouton qui grandit ne le grossit pas.
// Dessiné par le fil commun (NebulaGl), dans une TextureView (pas une SurfaceView) : elle se rogne avec des coins
// arrondis et se dessine dans l'ordre des vues de la bulle.
@SuppressLint("ViewConstructor")
class NebulaLiquidView(context: Context, appContext: AppContext) : NebulaGlView(context, appContext) {
  override val shader = FRAGMENT
  override val solid = false
  private var radiusPx = 0f

  @Volatile private var target = 0f
  @Volatile private var mode = 0f
  @Volatile private var seed = 0f
  @Volatile private var palette = PALETTE
  @Volatile private var unitPx = 0f
  // Le rayon des coins pour le dessin seul (une bulle a un coin plus petit : c'est son parent qui la rogne).
  @Volatile private var innerPx = 0f

  // Ce qui est à l'écran, sur le fil de dessin seulement.
  private val dye = PALETTE.copyOf()
  private var shown = 0f
  private var started = false
  private var last = System.nanoTime()

  init {
    outlineProvider = object : ViewOutlineProvider() {
      override fun getOutline(view: View, outline: Outline) {
        outline.setRoundRect(0, 0, view.width, view.height, radiusPx)
      }
    }
    clipToOutline = true
  }

  // Quinze nombres de 0 à 1 (cinq couleurs) ; une liste incomplète garde la palette violette.
  fun setPalette(value: List<Double>) {
    palette = if (value.size == 15) FloatArray(15) { value[it].toFloat() } else PALETTE
    stale = true
  }

  fun setUnit(dp: Double) {
    unitPx = dp.toFloat() * density
    stale = true
  }

  fun setProgress(value: Double) {
    target = value.toFloat().coerceIn(0f, 1f)
    stale = true
  }

  fun setMode(value: Int) {
    mode = value.toFloat()
    stale = true
  }

  fun setRadius(dp: Double) {
    radiusPx = dp.toFloat() * density
    invalidateOutline()
    stale = true
  }

  fun setInner(dp: Double) {
    innerPx = dp.toFloat() * density
    stale = true
  }

  fun setSeed(value: Double) {
    seed = value.toFloat()
    stale = true
  }

  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) {
    super.onLayout(changed, left, top, right, bottom)
    invalidateOutline()
  }

  // « Réduire les animations » : une image fixe (comme la planche quand le mouvement est réduit).
  override fun resting(now: Long) = still

  override fun draw(program: NebulaGl.Program, width: Int, height: Int, now: Long): Boolean {
    val seconds = min(0.05f, (now - last) / 1e9f)
    last = now
    val fixed = still || !started
    if (!started) {
      started = true
      shown = target
    }
    // La progression affichée rattrape la vraie en douceur (comme la planche).
    shown += (target - shown) * (if (fixed) 1f else min(1f, seconds * 4f))
    if (target >= 1f && 1f - shown < 0.004f) shown = 1f
    val wanted = palette
    val step = if (fixed) 1f else min(1f, seconds * 7f)
    for (i in dye.indices) dye[i] += (wanted[i] - dye[i]) * step
    // L'heure commune à toutes les vues : une bulle redessinée reprend le motif où il en était.
    val clock = ((now / 1_000_000L) % (LOOP_S * 1000).toLong()) / 1000f

    GLES20.glUniform2f(program.at("R"), width.toFloat(), height.toFloat())
    GLES20.glUniform1f(program.at("T"), (if (still) 3f else clock) + seed)
    GLES20.glUniform1f(program.at("P"), shown)
    GLES20.glUniform1f(program.at("M"), mode)
    GLES20.glUniform1f(program.at("RAD"), if (innerPx > 0f) min(innerPx, min(width, height) / 2f) else radiusPx)
    GLES20.glUniform1f(program.at("D"), density)
    GLES20.glUniform1f(program.at("Z"), seed)
    // Pas de lueur au-delà du cadre : la bulle est rognée à ses bords.
    GLES20.glUniform1f(program.at("PAD"), 1f)
    GLES20.glUniform3fv(program.at("C"), 5, dye, 0)
    GLES20.glUniform1f(program.at("U"), if (unitPx > 0f) unitPx else height.toFloat())
    GLES20.glClearColor(0f, 0f, 0f, 0f)
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
    GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, 3)
    return true
  }

  private companion object {
    // L'horloge repart de zéro toutes les 10 minutes : les calculs de bruit gardent leur précision.
    const val LOOP_S = 600f

    // La palette Nébula de la planche : #1c0d45, #5b2ad6, #9c72ff, #e07bf0, #ffc2a0.
    val PALETTE = floatArrayOf(
      0x1c / 255f, 0x0d / 255f, 0x45 / 255f,
      0x5b / 255f, 0x2a / 255f, 0xd6 / 255f,
      0x9c / 255f, 0x72 / 255f, 0xff / 255f,
      0xe0 / 255f, 0x7b / 255f, 0xf0 / 255f,
      0xff / 255f, 0xc2 / 255f, 0xa0 / 255f,
    )

    // Le shader de la planche (docs/pistes-contours, commit 2cdc2ec). Retouches : au tout début
    // de l'envoi, l'ondulation pouvait inverser les bornes du smoothstep (résultat indéfini en GLSL) et
    // faisait apparaître des taches nettes au milieu ; la borne haute reste maintenant au-dessus de la basse.
    // Les poussières scintillantes de la planche sont retirées (jugées moches sur le téléphone).
    const val FRAGMENT = """precision highp float;
uniform vec2 R;uniform float T,P,M,RAD,PAD,U,D,Z;uniform vec3 C[5];
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec3 pal(float t){t=clamp(t,0.,1.)*4.;vec3 c=mix(C[0],C[1],clamp(t,0.,1.));c=mix(c,C[2],clamp(t-1.,0.,1.));c=mix(c,C[3],clamp(t-2.,0.,1.));return mix(c,C[4],clamp(t-3.,0.,1.));}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float sm(vec2 p){float s=0.,a=.55;for(int i=0;i<3;i++){s+=a*n2(p);p=p*1.9+vec2(3.1,7.7);a*=.4;}return s/.86;}
float fl(vec2 p,float t){vec2 q=vec2(sm(p+vec2(0.,t*.12)),sm(p+vec2(5.2,1.3)-t*.1));vec2 r=vec2(sm(p+1.7*q+vec2(1.7,9.2)+t*.15),sm(p+1.7*q+vec2(8.3,2.8)-t*.12));return smoothstep(.22,.8,sm(p+1.8*r));}
vec3 flow(vec2 p,float t){return pal(fl(p,t));}
float grain(vec2 f,float t){vec3 q=fract(vec3(f.xyx+fract(t*7.13)*61.)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z)-.5;}
float s2(vec2 p){return n2(p)*.68+n2(p*2.03+vec2(3.1,7.7))*.32;}
void main(){
 vec2 f=gl_FragCoord.xy;vec2 c=R*.5;vec2 p=f-c;float k=R.y/600.;
 vec3 base=vec3(.07,.062,.085);
 if(M>2.5&&M<3.5){ // bouton : tout est dans la même image, le reflet du haut et le grain compris (aucune couture)
  vec3 q=flow(f/R.y*.3+vec2(T*.03,0.),T*1.3);float y=f.y/R.y;
  q+=smoothstep(.5,1.,y)*.3+smoothstep(0.,.5,y)*.06;
  q+=grain(f,T)*.13;gl_FragColor=vec4(clamp(q,0.,1.),1.);return;}
 if(M>9.5){ // la planche « Une seule lumière »
  float t=T-Z,gr=grain(f,floor(t*12.));vec2 u=f/D;vec3 q;
  if(M<10.5){float e=max(-box(p,c,RAD),0.)/D,w=s2(u/110.+Z+t*.05),an=2.3+Z+t*.42;
   float s=pow(.5+.5*dot(normalize(p/R+1e-4),vec2(cos(an),sin(an))),2.1),re=U/D*(.6+.8*w),m=clamp(exp(-e/re*2.6)*s,0.,1.);
   q=mix(vec3(.09,.086,.102),mix(C[1],C[2],exp(-e/re*7.)*.75),m)+gr*(.012+.075*m);}
  else if(M<11.5){float w=s2(u/120.+Z+vec2(t*.2,-t*.13));q=mix(C[1]*.92,C[2],smoothstep(.3,.85,w)*.2+f.y/R.y*.05);
   if(P<.999)q=mix(vec3(.137,.129,.153),q,1.-smoothstep(P*1.04-.03,P*1.04,f.x/R.x));q+=gr*.06;}
  else{vec2 z=f/R;float w=s2(z*1.6+t*.11),b=z.y-.25-z.x*.5+.09*sin(t*.7)+(w-.5)*.5;q=mix(C[0]*.7,C[1],exp(-b*b*7.));q=mix(q,C[2],exp(-b*b*46.)*.75)+gr*.075;}
  gl_FragColor=vec4(clamp(q,0.,1.),1.);return;}
 if(M>3.5){ // les dégradés de la planche « Boutons vivants »
  float t=T*1.3;vec2 u=f/U;vec2 s=u*.3+vec2(T*.03,0.);vec2 a=(f-R*.5)/U;vec3 q;float v;
  if(M<4.5){v=fl(s*1.6,t*1.1);q=mix(C[0]*.55,pal(.18+v*.46),smoothstep(.05,.75,v));}
  else if(M<5.5){v=1.-f.y/R.y*.95+(sm(vec2(u.x*.7+t*.08,t*.12))-.5)*.75+(fl(s,t)-.5)*.2;q=pal(v*.92);}
  else if(M<6.5){vec2 z=u*.55+vec2(t*.04,0.);v=abs(sm(z+1.6*vec2(sm(z*1.4+t*.05),sm(z*1.3+4.-t*.04)))-.52);q=pal(.2+.28*sm(z*1.2+7.))+(pal(.86)-pal(.3))*exp(-v*26.)*.85;}
  else if(M<7.5){a.x*=.55;float l=length(a);float w=l<.001?0.:atan(a.y,a.x);v=.5+.5*sin(w*2.-l*4.5+t*.7+sm(a*1.5+t*.1)*3.);q=pal(.12+v*.66+(1.-smoothstep(0.,.7,l))*.18);}
  else if(M<8.5){vec2 z=(f-vec2(R.x*(.5+.42*sin(t*.22)),R.y*.5))/U;float d1=length(z),d2=length(z-vec2(.42*cos(t*.22)+.12,.16));v=(1.-smoothstep(.55,1.35,d1))*smoothstep(.45,1.05,d2);q=mix(vec3(.04,.035,.055),pal(.3+v*.66),clamp(v*1.5,0.,1.));}
  else q=flow(s,t);
  q+=grain(f,T)*.13;gl_FragColor=vec4(clamp(q,0.,1.),1.);return;}
 vec2 b=R*.5-PAD;float d=box(p,b,RAD);float ins=1.-smoothstep(-1.,1.,d);float e=-d;
 vec3 g=flow(f/R.y*.95,T);float m;
 if(M<.5){float w=(sm(f/(170.*k)+T*.3)-.5)*110.*k*(.6+P);float reach=mix(16.*k,max(b.x,b.y)*1.2,pow(P,1.4));m=1.-smoothstep(reach*.1,max(reach+w,reach*.1+1.),e);}
 else if(M<1.5){vec2 o=vec2(-b.x,b.y)*.95+vec2(sin(T*.5),cos(T*.4))*30.*k;float w=(sm(f/(150.*k)+T*.3)-.5)*140.*k;m=1.-smoothstep(20.*k,280.*k+w,length(p-o));m=max(m,(1.-smoothstep(0.,22.*k,e))*.25);}
 else m=1.;
 m=clamp(m,0.,1.);vec3 col=mix(base,g*1.08,m);
 col+=grain(f,T)*.14;
 float og=exp(-max(d,0.)/(12.*k))*(1.-ins)*(M<.5?(.1+.5*P):M<1.5?.3:.45)*smoothstep(PAD,PAD*.3,d);
 gl_FragColor=vec4(col*ins+g*og,ins+og);}"""
  }
}
