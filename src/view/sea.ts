import * as T from 'three'
// 正交视角下以世界坐标生成浅滩、折面波纹和高光。水下结构通过透明混合可见。
export function sea() {
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, foam: { value: 1 }, currentOffset: { value: new T.Vector2() } },
    vertexShader: `varying vec3 world;
  void main(){world=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);}`,
    fragmentShader: `varying vec3 world;
  uniform float time,foam;
  uniform vec2 currentOffset;
  float hash(vec2 a){ vec3 p=fract(vec3(a.xyx)*vec3(.1031,.1030,.0973)); p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
  float facets(vec2 p){
    vec2 f=fract(p);return hash(floor(p)+vec2(0.,step(f.x,f.y)*.41));
  }
  void main(){
    vec2 q=mat2(.83,.555,-.555,.83)*world.xz;
    vec2 chart=mat2(.83,.555,-.555,.83)*currentOffset+q;
    vec2 p=chart*vec2(.5,1.45)+vec2(time*.08,0.);
    float n=facets(p)*.6+facets(p*.45)*.4;
    float light=clamp(.47-q.y*.021-q.x*.009+.15*sin(q.x*.35+q.y*.16)+n*.21,0.,1.);
    vec3 color=mix(vec3(.025,.32,.57),vec3(.045,.76,.83),light);
    color+=(n-.5)*.075;
    float d=length(max(abs(world.xz-vec2(1.,.6))-vec2(9.,6.),0.));
    color*=.66+.34*smoothstep(.0,3.,d+n*1.4);
    vec2 tile=vec2(chart.x*.71+time*.16,chart.y*3.4+sin(chart.x*1.8+time*.7)*.21);
    float k=hash(floor(tile));
    float line=length((fract(tile)-.5)*vec2(1.,3.9));
    float glint=smoothstep(.82,1.,k)*(.57+.43*sin(k*1200.+time*2.));
    color+=vec3(.67,.94,1.)*(1.-smoothstep(.23,.46,line))*glint;
    float dist=length(vec2(min(abs(abs(world.x)-7.),abs(world.x-1.)),abs(world.z)-4.));
    if(dist<1.85)color+=foam*.45*(1.-smoothstep(.0,.21,abs(dist-1.16-.11*sin(time*2.+q.y*11.))));
    gl_FragColor=vec4(color,.78);
  }`,
  })
  const water = new T.Mesh(new T.PlaneGeometry(500, 500), mat)
  water.rotation.x = -Math.PI / 2
  water.position.y = -2.22
  return water
}
