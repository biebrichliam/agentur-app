/* Seidenhintergrund und Glaskanten. Das Bild wird einmal in der echten Bildschirmauflösung gerechnet und steht danach still: scharf, aber ohne Dauerlast. */
(() => {
  const VS = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;uniform vec2 r;uniform vec3 a,z;uniform float hell;
  float falte(float x,float s){float t=sin(x);return 1.-sqrt(t*t+s);} // weiche Mulde, scharfer Grat
  float h(vec2 p){
    p+=.5*vec2(sin(p.y*1.1+.6),cos(p.x*.9-.4));
    float w=p.x*.8+p.y*1.7+1.5*sin(p.x*.6-p.y*.35+.8);
    return .95*falte(w*.95,.006)+.34*falte(w*2.3+1.5*sin(p.x*.8+p.y*.4),.012)+.1*falte(w*5.6+2.4*sin(p.x*.9-p.y*.5),.03);
  }
  vec3 m(vec3 x,vec3 y,float t){return mix(x,y,clamp(t,0.,1.));}
  void main(){
    vec2 q=gl_FragCoord.xy/r.y,u=gl_FragCoord.xy/r;vec2 p=(q-vec2(r.x/r.y*.5,.5))*2.5+vec2(.35,.2);
    float e=2.5/r.y,c=h(p),dx=(h(p+vec2(e,0.))-h(p-vec2(e,0.)))/(2.*e),dy=(h(p+vec2(0.,e))-h(p-vec2(0.,e)))/(2.*e);
    vec3 n=normalize(vec3(-dx*.55,-dy*.55,1.)),l=normalize(vec3(-.45,.8,.75)),v=vec3(0.,0.,1.);
    float d=clamp(dot(n,l),0.,1.),s=pow(clamp(dot(reflect(-l,n),v),0.,1.),16.),k=clamp(c*.75,0.,1.);
    float warm=smoothstep(.3,1.05,u.x*.42+(1.-u.y)*.78+.12*c-.05);
    vec3 A=pow(a,vec3(1./2.2)),Z=pow(z,vec3(1./2.2)),col;
    if(hell>.5){
      vec3 lo=mix(m(vec3(1.),A,.74),m(vec3(1.),Z,.95),warm);lo=mix(lo,vec3(1.),2.4*warm*(1.-warm));
      for(int i=0;i<4;i++){float L=dot(pow(lo,vec3(2.2)),vec3(.2126,.7152,.0722));lo=mix(lo,vec3(1.),clamp((.47-L)/(1.-L),0.,1.));} // dunkle Akzentfarben aufhellen, damit Text darauf lesbar bleibt
      vec3 hi=mix(m(vec3(1.),A,.2),m(vec3(1.),Z,.28),warm);
      col=m(lo,hi,smoothstep(.12,.92,d*.95+k*.12));col=m(col,vec3(1.),s*.75);
    }else{
      vec3 lo=mix(A*.05+.008,Z*.05+.006,warm),hi=mix(A*.55,Z*.42,warm)*(1.-1.6*warm*(1.-warm));
      col=m(lo,hi,pow(d,2.4)*.95);col+=s*mix(A,Z,warm)*.3;
      col*=min(1.,pow(.12/max(dot(pow(col,vec3(2.2)),vec3(.2126,.7152,.0722)),.001),.4545)); // nie heller, als weißer Text es verträgt
    }
    gl_FragColor=vec4(col+(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.,1.);
  }`;
  const lin = (x, i) => { const c = parseInt(x.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, rgb = (x) => [1, 3, 5].map((i) => lin(x, i));
  let last = null, key = '', timer = 0;
  function malen() {
    const box = document.querySelector('.licht'), W = innerWidth, H = Math.max(innerHeight, 1), dpr = Math.min(devicePixelRatio || 1, 3), f = Math.min(1, 7680 / (Math.max(W, H) * dpr)), w = Math.round(W * dpr * f), h = Math.round(H * dpr * f), k = [w, h, ...last].join();
    if (!box || k === key) return;
    const g = document.createElement('canvas'); g.width = w; g.height = h;
    const gl = g.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true }); if (!gl) return; // ohne Grafikkarte bleiben die weichen Farbverläufe
    const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(pr, sh); }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'p'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'p'), 2, gl.FLOAT, false, 0, 0);
    const u = (n) => gl.getUniformLocation(pr, n); gl.uniform2f(u('r'), w, h); gl.uniform3fv(u('a'), rgb(last[0])); gl.uniform3fv(u('z'), rgb(last[1])); gl.uniform1f(u('hell'), last[2] ? 1 : 0); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3);
    let c = box.querySelector('canvas'); if (!c) box.append((c = document.createElement('canvas'))); c.width = w; c.height = h; c.getContext('2d').drawImage(g, 0, 0); gl.getExtension('WEBGL_lose_context')?.loseContext(); key = k; box.classList.add('seide');
  }
  window.seide = (accent, zwei, hell) => { const neu = !last; last = [accent, zwei, hell]; clearTimeout(timer); if (neu) malen(); else timer = setTimeout(malen, 60); };
  let W0 = innerWidth, H0 = innerHeight; addEventListener('resize', () => { if (innerWidth === W0 && Math.abs(innerHeight - H0) < 130) return; W0 = innerWidth; H0 = innerHeight; clearTimeout(timer); timer = setTimeout(() => last && malen(), 180); }); // eine auf- und zuklappende Adressleiste zählt nicht

  /* Echte Lichtbrechung an der Glaskante. Nur Chrome und Edge können das, alle anderen zeigen normales Milchglas. */
  const kann = navigator.userAgentData?.brands?.some((b) => /Chromium/.test(b.brand)) && !matchMedia('(prefers-reduced-transparency: reduce)').matches, NS = 'http://www.w3.org/2000/svg'; let defs, nr = 0;
  window.linse = (el, { rand = 22, kraft = 52, blur = 8 } = {}) => {
    if (!kann || !el) return; const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight); if (!w || !h || w * h > 260000) return;
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h; const im = x.createImageData(w, h), R = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h / 2);
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) { // Abstand zur gerundeten Kante, daraus die Biegung nach innen
      const px = i + .5 - w / 2, py = j + .5 - h / 2, ax = Math.abs(px) - (w / 2 - R), ay = Math.abs(py) - (h / 2 - R), ix = Math.max(ax, 0), iy = Math.max(ay, 0), L = Math.hypot(ix, iy), t = R - L - Math.min(Math.max(ax, ay), 0), b = Math.max(0, 1 - t / rand) ** 2.2;
      const nx = L ? ix / L : ax > ay ? 1 : 0, ny = L ? iy / L : ax > ay ? 0 : 1; im.data[o] = 128 - Math.sign(px) * nx * b * 127; im.data[o + 1] = 128 - Math.sign(py) * ny * b * 127; im.data[o + 2] = 128; im.data[o + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    if (!defs) { const s = document.createElementNS(NS, 'svg'); s.setAttribute('width', 0); s.setAttribute('height', 0); s.setAttribute('aria-hidden', 'true'); s.style.position = 'absolute'; document.body.append(s); defs = s; }
    const id = el.dataset.linse || (el.dataset.linse = 'linse' + ++nr); let f = defs.querySelector('#' + id); if (!f) { f = document.createElementNS(NS, 'filter'); f.id = id; defs.append(f); }
    for (const [k, v] of Object.entries({ x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, v);
    f.innerHTML = `<feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="b"/><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" result="k"/><feDisplacementMap in="b" in2="k" scale="${kraft}" xChannelSelector="R" yChannelSelector="G" result="d"/><feColorMatrix in="d" type="saturate" values="1.5"/>`;
    el.style.backdropFilter = `url(#${id})`;
  };
  window.linsenWeg = () => defs?.replaceChildren();

  /* Der Lichtpunkt auf der Glaskante folgt der Maus. */
  if (matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) { let an = 0; addEventListener('pointermove', (e) => { if (an) return; an = requestAnimationFrame(() => { an = 0; document.querySelectorAll('.glas,.ruhig,.buehne,.leiste').forEach((g) => { const b = g.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) return; g.style.setProperty('--mx', e.clientX - b.left + 'px'); g.style.setProperty('--my', e.clientY - b.top + 'px'); }); }); }, { passive: true }); }
})();
