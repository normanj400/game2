(() => {
  const desk = document.querySelector('#desk');
  const surface = document.querySelector('#desk-texture');
  const ctx = surface.getContext('2d');
  const body = document.body;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  // Three pigments per finish: shade, light and a local accent.
  const finishes = {
    beach: ['coast', '#227f93', '#a2dbcc', '#e6c795'],
    underwater: ['shoal', '#287985', '#b6d7b8', '#e8d9a7'],
    'deep-water': ['deep', '#0b2947', '#447d9d', '#78cbd0'],
    drafting: ['wood', '#231d1c', '#665344', '#c1bbb0'],
    concrete: ['cement', '#757d7b', '#c2c1b5', '#7d8988'],
    marble: ['marble', '#949fa0', '#f6efe4', '#ae9380'],
    mineral: ['schist', '#354746', '#899071', '#d3bb83'],
    void: ['bend']
  };
  const water = new Set(['coast', 'shoal', 'deep']);
  let w, h, theme, kind, gridColor, deskColor, base, glints, frame, previous;
  const grainTiles = new Map();
  let stream;
  function streamHalfWidth() { return Math.max(19, Math.min(54, w*.05)); }

  // Sample the completed desk as one texture. DOM windows sit above this canvas.
  function createStream() {
    const layer = document.createElement('canvas');
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = 'position:absolute;top:0;pointer-events:none';
    const gl = layer.getContext('webgl', { alpha:true, antialias:false, depth:false, stencil:false });
    if (!gl) return createFilteredStream();
    const program = gl.createProgram();
    const sources = [
      [gl.VERTEX_SHADER, 'attribute vec2 point; void main(){gl_Position=vec4(point,0.,1.);}'],
      [gl.FRAGMENT_SHADER, `
        precision highp float;
        uniform sampler2D stone;
        uniform vec2 size;
        uniform float left, time, halfWidth;
        void main() {
          vec2 p = vec2(left + gl_FragCoord.x, size.y - gl_FragCoord.y);
          float y = p.y / size.y;
          float center = size.x * (.76 - .21*y + .024*sin(7.*y-.8));
          float width = halfWidth * (1. + .14*sin(y*12.+.5) + .06*sin(y*31.));
          float across = (p.x-center)/width;
          float mask = 1. - smoothstep(.82, 1., abs(across));
          if (mask <= 0.) discard;
          float wave = sin(p.y*.072-time*2.6 + 2.3*across + .65*sin(p.y*.025-time*.82));
          float ripple = sin(p.y*.127-time*4.1 - 1.6*across);
          float downstream = p.y - time*32.;
          float kink = abs(fract(across*1.35 + .18*sin(downstream*.034))-.5);
          float phase = downstream*.17 + 2.7*kink + .48*sin(across*11.+downstream*.023)
                      + .65*sin(downstream*.047);
          float crest = pow(.5+.5*cos(phase), 10.);
          vec2 offset = vec2(across * (5.2 + 1.6*wave) + 1.2*ripple,
                             2.5*wave + 1.2*ripple + 6.*crest);
          vec3 rock = texture2D(stone, (p + mask*offset)/size).rgb;
          float glint = pow(max(0., .7*wave + .3*ripple), 4.);
          float bank = exp(-55.*(across+.74)*(across+.74));
          vec3 light = vec3(.82,.94,.91)*(.047*glint + .033*bank + .083*crest);
          gl_FragColor = vec4(mix(rock, rock*.955 + light, mask), 1.);
        }`]
    ];
    for (const [type, source] of sources) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader);
      gl.attachShader(program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return createFilteredStream();
    }
    gl.useProgram(program);
    const triangle = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    const point = gl.getAttribLocation(program, 'point');
    gl.enableVertexAttribArray(point); gl.vertexAttribPointer(point,2,gl.FLOAT,false,0,0);
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
    for (const filter of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,filter,gl.LINEAR);
    const uniforms = Object.fromEntries(['size','left','halfWidth','time'].map(key=>[key,gl.getUniformLocation(program,key)]));
    surface.after(layer);
    layer.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      layer.remove();
      stream = createFilteredStream();
      rebuild();
    });
    return {
      layer,
      prepare() {
        const halfWidth = streamHalfWidth();
        const left = Math.max(0,Math.floor(w*.52-halfWidth*1.25));
        layer.width = Math.min(w,Math.ceil(w*.79+halfWidth*1.25)) - left;
        layer.height = h; layer.style.left = left+'px';
        gl.viewport(0,0,layer.width,h);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,surface);
        gl.uniform2f(uniforms.size,w,h); gl.uniform1f(uniforms.left,left); gl.uniform1f(uniforms.halfWidth,halfWidth);
      },
      paint(time) {
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform1f(uniforms.time,time); gl.drawArrays(gl.TRIANGLES,0,3);
      }
    };
  }

  // Native SVG displacement handles browsers without a WebGL context.
  function createFilteredStream() {
    const ns = 'http://www.w3.org/2000/svg';
    const layer = document.createElementNS(ns,'svg');
    layer.setAttribute('aria-hidden','true');
    layer.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    layer.innerHTML = `<defs><clipPath id="stream-bank"><path/></clipPath>
      <filter id="stream-glass" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feTurbulence x="0" y="0" width="128" height="128" type="turbulence" baseFrequency=".016 .077" numOctaves="2" stitchTiles="stitch"/>
        <feTile/><feOffset result="movingWater"/><feDisplacementMap in="SourceGraphic" in2="movingWater" scale="19" xChannelSelector="R" yChannelSelector="G"/>
      </filter></defs><g clip-path="url(#stream-bank)"><image filter="url(#stream-glass)"/></g>`;
    const filter = layer.querySelector('filter');
    const offset = layer.querySelector('feOffset');
    surface.after(layer);
    return {
      layer,
      prepare() {
        layer.setAttribute('width',w); layer.setAttribute('height',h);
        const halfWidth = streamHalfWidth();
        const left=[], right=[];
        for (let row=0;row<h+8;row+=8) {
          const y=row/h, center=w*(.76-.21*y+.024*Math.sin(7*y-.8));
          const radius=halfWidth*(1+.14*Math.sin(y*12+.5)+.06*Math.sin(y*31));
          left.push([center-radius,row]); right.push([center+radius,row]);
        }
        layer.querySelector('path').setAttribute('d','M'+left.concat(right.reverse()).join(' L')+' Z');
        filter.setAttribute('x',0); filter.setAttribute('y',-128);
        filter.setAttribute('width',w); filter.setAttribute('height',h+256);
        const image=layer.querySelector('image');
        image.setAttribute('width',w); image.setAttribute('height',h); image.setAttribute('href',surface.toDataURL());
      },
      paint(time) { offset.setAttribute('dy',(time*30)%128); }
    };
  }

  function canvas(width, height) {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    return c;
  }
  function rgb(hex) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
  function clamp(x) { return Math.min(1, Math.max(0, x)); }
  function smooth(x) { x = clamp(x); return x*x*(3-2*x); }
  function rand(x, y) {
    let v = Math.imul(x + 109, 1597334677) ^ Math.imul(y + 83, 3812015801);
    v = Math.imul(v ^ v >>> 16, 2246822519);
    return ((v ^ v >>> 13) >>> 0) / 4294967296;
  }
  function noise(x,y) {
    const i = Math.floor(x), j = Math.floor(y), a = smooth(x-i), b = smooth(y-j);
    return (rand(i,j)*(1-a)+rand(i+1,j)*a)*(1-b) + (rand(i,j+1)*(1-a)+rand(i+1,j+1)*a)*b;
  }
  function grain(directional) {
    const key = directional ? 'fibres' : 'pores';
    if (grainTiles.has(key)) return grainTiles.get(key);
    const tile = canvas(256,256), g = tile.getContext('2d');
    const pixels = g.createImageData(256,256);
    for (let i=0;i<pixels.data.length;i+=4) {
      const x = (i/4)%256, y = Math.floor(i/1024);
      const n = directional ? .55*noise(x*.14,y+7)+.45*rand(x,y) : rand(x,y);
      const light = n>.5;
      pixels.data[i]=light?255:33; pixels.data[i+1]=light?246:28; pixels.data[i+2]=light?223:30;
      pixels.data[i+3]=Math.abs(n-.5)*(directional?120:94);
    }
    g.putImageData(pixels,0,0); grainTiles.set(key,tile); return tile;
  }

  function paintField(target, palette) {
    const ratio = Math.min(1, 780 / Math.max(w,h));
    const wash = canvas(Math.max(1,Math.round(w*ratio)),Math.max(1,Math.round(h*ratio)));
    const g = wash.getContext('2d'), p = g.createImageData(wash.width,wash.height);
    const [dark,light,accent] = palette.map(rgb), ground = rgb(deskColor);
    const strength = kind === 'marble' ? 1 : .70;
    for (let j=0;j<wash.height;j++) {
      for (let i=0;i<wash.width;i++) {
        const x = i/wash.width, y = j/wash.height;
        const cloud = noise(x*3+.6,y*2.8+2), drift = noise(x*6,y*5);
        let t = .55*cloud+.3*(1-y)+.15*drift, a = 0;
        if (kind==='wood') {
          const fibre = y + x*.035 + .12*noise(x*2.6,y*2.1) + .025*noise(x*5,y*3);
          t = .18+.42*noise(x*1.5, fibre*12)+.26*Math.sin(fibre*23)+.15*cloud;
          t += .13*noise(x*4,fibre*110)-.09*Math.pow(.5+.5*Math.cos(fibre*255+cloud*5),8);
        } else if (kind==='marble' || kind==='schist') {
          const fold = y+.53*x+.32*noise(x*2.7,y*2.4)+.09*drift+.018*noise(x*14,y*15);
          const vein = Math.abs(Math.sin(fold*(kind==='marble'?8:17)+.8));
          t = kind==='marble' ? .88-.32*cloud : .25+.45*cloud+.18*Math.sin(fold*15);
          t -= .40*Math.exp(-vein*vein*27);
          if (kind === 'marble') a=.6*Math.exp(-Math.pow(vein-.105,2)*1700)*smooth((drift-.38)*4);
        } else if (kind==='cement') {
          t=.25+.51*cloud+.22*drift+.09*noise(x*25,y*28);
        } else if (kind==='shoal') {
          const bed = y+.21*x+.15*cloud;
          t=.3+.39*cloud+.19*Math.sin(bed*18);
          a=(.15+.40*(1-y))*cloud;
        } else if (kind==='deep') {
          t=.06+.55*(1-y)+.25*cloud;
          a=(1-y)*.32*Math.pow(.5+.5*Math.cos((x+.36*y+.13*cloud)*16),3);
        } else if (kind==='coast') {
          t=.3+.34*cloud+.16*Math.sin(8*(y+.25*x+.23*cloud));
          a=.23*cloud*(1-x);
        }
        t=clamp(t); a=clamp(a);
        const k=(j*wash.width+i)*4;
        for(let c=0;c<3;c++) {
          const pigment=(dark[c]+(light[c]-dark[c])*t)*(1-a)+accent[c]*a;
          p.data[k+c]=ground[c]+(pigment-ground[c])*strength;
        }
        p.data[k+3]=255;
      }
    }
    g.putImageData(p,0,0); target.drawImage(wash,0,0,w,h);
  }

  function makeBase() {
    base=canvas(w,h); const g=base.getContext('2d');
    g.fillStyle=deskColor; g.fillRect(0,0,w,h);
    if (kind === 'bend') return;
    paintField(g,finishes[theme].slice(1));
    g.globalAlpha = .62;
    g.fillStyle=g.createPattern(grain(kind==='wood'), 'repeat'); g.fillRect(0,0,w,h);
  }

  function causticTile() {
    if(glints) return glints;
    const size=320; glints=canvas(size,size); const g=glints.getContext('2d'), p=g.createImageData(size,size);
    for(let i=0;i<size*size;i++) {
      const x=(i%size)*Math.PI*2/size,y=Math.floor(i/size)*Math.PI*2/size;
      const u=x+.53*Math.sin(y+.43*Math.cos(2*x))+.13*Math.sin(2*y+x);
      const v=y+.55*Math.cos(x+.3*Math.sin(2*y))+.14*Math.cos(x-y);
      const field=Math.cos(3*u)+Math.cos(3*v)+.58*Math.cos(3*u+3*v+.4);
      const k=i*4; p.data[k]=228;p.data[k+1]=252;p.data[k+2]=223;
      p.data[k+3]=Math.round(170*Math.exp(-Math.pow((field+.65)*3.4,2))+32*Math.exp(-field*field));
    }
    g.putImageData(p,0,0);return glints;
  }
  function waterLight(time) {
    const swell=Math.sin(time*.51), lift=Math.cos(time*.43);
    ctx.save();
    ctx.translate(w*(.50+.035*swell),h*(.34+.036*lift));ctx.rotate(-.29);ctx.scale(1,.46);
    const r=Math.max(w,h)*.76, light=ctx.createRadialGradient(0,0,0,0,0,r);
    light.addColorStop(0,'#efffce38');light.addColorStop(1,'#ffffff00');
    ctx.fillStyle=light;ctx.fillRect(-r,-r,2*r,2*r);
    ctx.restore();
    ctx.save();
    const span=Math.max(w,h)*(kind==='deep'?1.24:.84);
    ctx.translate(span*.035*swell,span*.026*lift);
    ctx.scale(span/320,(kind==='deep'?.94:.56)*span/320);
    ctx.transform(1,.07,-.22,1,0,0);
    ctx.globalAlpha=0.14;
    ctx.fillStyle=ctx.createPattern(causticTile(),'repeat');
    // Drift each band by a fraction of a tile. The highlights flex as a swell passes.
    const strip=8;
    const extent=Math.ceil(Math.max(w,h)*320/span/.56)+200;
    for(let y=-160;y<extent;y+=strip) {
      const offset=5*Math.sin(y*.012+time*.63)+2*Math.sin(y*.029-time*.4);
      ctx.save();ctx.translate(offset,0);
      ctx.fillRect(-160,y,extent+320,strip+.25);ctx.restore();
    }
    ctx.restore();
  }

  function windowBounds() {
    return [...desk.querySelectorAll('.window:not([hidden])')].map(panel => ({
      left: panel.offsetLeft, top: panel.offsetTop,
      right: panel.offsetLeft + panel.offsetWidth, bottom: panel.offsetTop + panel.offsetHeight
    }));
  }

  function grid(time, panels) {
    const wet=water.has(kind), amplitude=1.65;
    const step=panels.length?6:wet?24:Math.max(w,h);
    function point(x,y,start) {
      let dx=0,dy=0;
      if(wet) {
        dx=amplitude*Math.sin(y*.016+x*.004+time*.70);
        dy=amplitude*Math.cos(x*.013-y*.006-time*.53);
      }
      const radius = 50;
      let nearest = radius;
      for(const {left,top,right,bottom} of panels) {
        const ex=Math.max(left,Math.min(right,x))-x, ey=Math.max(top,Math.min(bottom,y))-y;
        const gap=Math.hypot(ex,ey);
        if(gap===0) { dx=dy=0; break; }
        if(gap<nearest) {
          nearest=gap;
          const pull=10.5*Math.sin(gap/radius*Math.PI)/gap;dx=pull*ex;dy=pull*ey;
        }
      }
      if(start) ctx.moveTo(x+dx,y+dy); else ctx.lineTo(x+dx,y+dy);
    }
    ctx.beginPath();
    for(let x=4.5;x<w;x+=16) {point(x,-3,true);for(let y=step;y<h;y+=step) point(x,y);point(x,h+3);}
    for(let y=4.5;y<h;y+=16) {point(-3,y,true);for(let x=step;x<w;x+=step) point(x,y);point(w+3,y);}
    ctx.strokeStyle=gridColor;ctx.lineWidth=1;ctx.stroke();
  }
  function draw(now) {
    ctx.drawImage(base,0,0);
    const time=reduced.matches?0:now/1000;
    if(water.has(kind)) waterLight(time);
    grid(time, kind === 'bend' ? windowBounds() : []);
  }
  function animate(now) {
    if(now-previous>=40) {
      if(kind==='schist') stream.paint(now/1000);
      else draw(now);
      previous=now;
    }
    frame=requestAnimationFrame(animate);
  }
  function rebuild() {
    cancelAnimationFrame(frame);
    w=desk.clientWidth; h=desk.clientHeight; theme=body.dataset.theme;
    kind=finishes[theme][0];body.toggleAttribute('data-water',water.has(kind));
    if(!w || !h) return;
    const style=getComputedStyle(body);
    deskColor=style.getPropertyValue('--desk').trim();
    gridColor=style.getPropertyValue('--grid').trim();
    surface.width=w;surface.height=h;
    makeBase();
    previous=performance.now();draw(previous);
    if(kind==='schist') {
      stream ??= createStream();
      stream.layer.style.display='block';
      stream.prepare();
      stream.paint(reduced.matches?0:previous/1000);
    } else if(stream) stream.layer.style.display='none';
    if((water.has(kind) || kind==='schist') && !reduced.matches && !document.hidden) frame=requestAnimationFrame(animate);
  }
  new ResizeObserver(rebuild).observe(desk);
  new MutationObserver(rebuild).observe(body,{attributes:true,attributeFilter:['data-theme']});
  new MutationObserver(records => {
    if (kind === 'bend' && records.some(r => r.target.matches('.window'))) draw(0);
  })
    .observe(desk,{attributes:true,subtree:true,attributeFilter:['hidden','style']});
  reduced.addEventListener('change',rebuild);
  document.addEventListener('visibilitychange',rebuild);
  rebuild();
})();
