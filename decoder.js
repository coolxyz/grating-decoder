/* Standalone numerical core. No file access or sample-specific parameters. */
'use strict';
const Decoder = (() => {
  const PI = Math.PI, TAU = 2*PI;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const vector = (p, a) => [Math.cos(a*PI/180)/p, -Math.sin(a*PI/180)/p];

  // Radix-2 FFT with precomputed permutation and twiddle factors.
  function spectrum(n) {
    const re = new Float64Array(n*n), im = new Float64Array(n*n);
    const win = new Float64Array(n), rev = new Uint16Array(n);
    const cos = new Float64Array(n), sin = new Float64Array(n);
    for (let i=0; i<n; i++) {
      win[i] = (1-Math.cos(TAU*i/(n-1)))/2;
      rev[i] = (rev[i>>1]>>1) | ((i&1)*n/2);
      cos[i] = Math.cos(TAU*i/n);
      sin[i] = -Math.sin(TAU*i/n);
    }
    function fft(start, stride) {
      for (let i=0;i<n;i++) if (rev[i]>i) {
        const a=start+i*stride, b=start+rev[i]*stride;
        let t=re[a]; re[a]=re[b]; re[b]=t;
        t=im[a]; im[a]=im[b]; im[b]=t;
      }
      for (let half=1; half<n; half*=2) {
        const step=n/(2*half);
        for (let j=0;j<n;j+=2*half) {
          for (let k=0;k<half;k++) {
            const a=start+(j+k)*stride, b=a+half*stride;
            const c=cos[k*step], s=sin[k*step];
            const u=re[b]*c-im[b]*s, v=re[b]*s+im[b]*c;
            re[b]=re[a]-u; im[b]=im[a]-v;
            re[a]+=u; im[a]+=v;
          }
        }
      }
    }
    function power(x,y) {
      const i=((y+n)%n)*n+(x+n)%n;
      return re[i]*re[i]+im[i]*im[i];
    }
    function offset(l,m,r) {
      l=Math.log(l+1e-12); m=Math.log(m+1e-12); r=Math.log(r+1e-12);
      return clamp((l-r)/Math.min(2*(l+r-2*m),-1e-9),-.5,.5);
    }
    return function peak(gray,w,x0,y0) {
      let sum=0, sq=0;
      for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
        const v=gray[(y0+y)*w+x0+x];
        sum+=v; sq+=v*v;
      }
      const mean=sum/(n*n);
      if (sq/(n*n)-mean*mean<1) return null;
      im.fill(0);
      for (let y=0;y<n;y++) {
        for (let x=0;x<n;x++) re[y*n+x]=(gray[(y0+y)*w+x0+x]-mean)*win[x]*win[y];
        fft(y*n,1);
      }
      for (let x=0;x<n;x++) fft(x,n);
      let best=0, total=0, u=0, v=0;
      for (let y=-n/2;y<n/2;y++) for (let x=0;x<n/2;x++) {
        const d=x*x+y*y;
        if (d<25 || d>(n/2.4)**2) continue;
        const p=power(x,y)*(x===0?.5:1);
        total+=p;
        if (p>best) { best=p; u=x; v=y; }
      }
      if (total<1) return null;
      const center=power(u,v);
      const fx=(u+offset(power(u-1,v),center,power(u+1,v)))/n;
      const fy=(v+offset(power(u,v-1),center,power(u,v+1)))/n;
      return {fx,fy,q:best/total,x:x0+n/2,y:y0+n/2};
    };
  }

  const spectra=new Map();
  function scan(gray,w,h,limit=24) {
    if (Math.min(w,h)<64) throw Error('选区太小，请扩大到至少 64 × 64 像素。');
    const n=Math.min(w,h)<128?64:128;
    if(!spectra.has(n)) spectra.set(n,spectrum(n));
    const peak=spectra.get(n);
    const nx=Math.min(limit,Math.ceil((w-n)*2/n)), ny=Math.min(limit,Math.ceil((h-n)*2/n));
    const tiles=[];
    for (let j=0;j<=ny;j++) for (let i=0;i<=nx;i++) {
      const t=peak(gray,w,Math.floor((w-n)*i/(nx||1)),Math.floor((h-n)*j/(ny||1)));
      if (t && t.q>.009) tiles.push(t);
    }
    if (!tiles.length) return null;
    // Match both signs of the spectral peak, allowing gradual perspective drift.
    const distance=(a,b)=>Math.min((a.fx-b.fx)**2+(a.fy-b.fy)**2,
                                    (a.fx+b.fx)**2+(a.fy+b.fy)**2);
    let best, weight=0;
    for (const t of tiles) {
      const threshold=.10**2*(t.fx*t.fx+t.fy*t.fy);
      let score=0;
      for (const s of tiles) if (distance(t,s)<threshold) score+=s.q;
      if (score>weight) { best=t; weight=score; }
    }
    const group=tiles.filter(t=>distance(t,best)<.35**2*(best.fx**2+best.fy**2));
    let fx=0,fy=0,q=0;
    for (const t of group) {
      if (best.fx*t.fx+best.fy*t.fy<0) { t.fx*=-1; t.fy*=-1; }
      fx+=t.q*t.fx; fy+=t.q*t.fy; q+=t.q;
    }
    const period=q/Math.hypot(fx,fy), angle=(Math.atan2(-fy,fx)*180/PI+270)%180-90;
    if (fx<0) for (const t of group) { t.fx*=-1; t.fy*=-1; }
    return {period,angle,group,n,confidence:q/group.length,coverage:group.length/((nx+1)*(ny+1))};
  }

  // Dense rows/columns of matching tiles give an editable first crop.
  function locate(gray,w,h) {
    const s=scan(gray,w,h);
    if (!s || s.group.length<5 || s.confidence<.025) return null;
    function bounds(axis,size) {
      const counts=new Map();
      for (const t of s.group) counts.set(t[axis],(counts.get(t[axis])||0)+1);
      const min=Math.max(...counts.values())*.48;
      const a=[...counts.keys()].filter(k=>counts.get(k)>=min);
      const l=Math.min(...a), r=Math.max(...a);
      if(l===s.n/2 && r===size-s.n/2) return [0,size];
      const margin=r-l<=s.n*3.6?Math.round(s.n*.16):-Math.round(s.n*.12);
      return [l===s.n/2?l+20:l-margin, r===size-s.n/2?r-20:r+margin];
    }
    const [x,r]=bounds('x',w), [y,b]=bounds('y',h);
    if (r-x<128 || b-y<128) return null;
    return {x,y,w:r-x,h:b-y};
  }

  function solve(a) {
    for (let i=0;i<9;i++) {
      let pivot=i;
      for(let k=i+1;k<9;k++) if(Math.abs(a[k][i])>Math.abs(a[pivot][i])) pivot=k;
      [a[i],a[pivot]]=[a[pivot],a[i]];
      const d=a[i][i];
      if (Math.abs(d)<1e-14) return null;
      for (let j=i;j<=9;j++) a[i][j]/=d;
      for (let k=0;k<9;k++) if (k!==i) {
        const f=a[k][i];
        for (let j=i;j<=9;j++) a[k][j]-=f*a[i][j];
      }
    }
    return a.map(row=>row[9]);
  }

  // Jointly fit both derivatives of a cubic surface. Reject local outliers.
  function fit(s,w,h) {
    if (s.group.length<10) return null;
    const rows=s.group.map(t=>{
      const x=t.x/w-.5, y=t.y/h-.5;
      const dx=[1,0,2*x,y,0,3*x*x,2*x*y,y*y,0].map(k=>k/w);
      const dy=[0,1,0,x,2*y,0,x*x,2*x*y,3*y*y].map(k=>k/h);
      return {dx,dy,...t,weight:t.q};
    });
    let c;
    for (let pass=0;pass<4;pass++) {
      const a=Array.from({length:9},()=>new Float64Array(10));
      for (const {dx,dy,fx,fy,weight} of rows) {
        for (let i=0;i<9;i++) {
          for (let j=0;j<9;j++) a[i][j]+=weight*(dx[i]*dx[j]+dy[i]*dy[j]);
          a[i][9]+=weight*(dx[i]*fx+dy[i]*fy);
        }
      }
      c=solve(a);
      if (!c) return null;
      const dot=r=>r.reduce((sum,v,i)=>sum+v*c[i],0);
      for(const row of rows) {
        const error=Math.hypot(dot(row.dx)-row.fx,dot(row.dy)-row.fy);
        row.weight=row.q/(1+(error*s.period/.016)**2);
      }
    }
    return c;
  }

  function blur(input,w,h,r,passes=2) {
    const tmp=new Float32Array(w*h), out=new Float32Array(w*h);
    function run(src,dst,n,lines,step,pitch) {
      const mirror=k=>k<0?-k:k>=n?2*n-2-k:k;
      for(let j=0;j<lines;j++) {
        const start=j*pitch;
        let sum=0;
        for(let k=-r;k<=r;k++) sum+=src[start+Math.abs(k)*step];
        for(let k=0;k<n;k++) {
          dst[start+k*step]=sum/(2*r+1);
          sum+=src[start+mirror(k+r+1)*step]-src[start+mirror(k-r)*step];
        }
      }
    }
    r=Math.min(r,w-2,h-2);
    for(let pass=0;pass<passes;pass++) {
      run(pass?out:input,tmp,w,h,1,w);
      run(tmp,out,h,w,w,1);
    }
    return out;
  }

  // Squaring removes pi flips inside strokes. Unwrap then halve on a coarse grid.
  function reference(a,b,w,h,p) {
    const step=Math.max(1,Math.round(p/2)), nx=Math.ceil(w/step), ny=Math.ceil(h/step);
    const u=new Float32Array(nx*ny), v=new Float32Array(nx*ny);
    for(let y=0;y<ny;y++) for(let x=0;x<nx;x++) {
      const i=(y*w+x)*step, j=y*nx+x, scale=Math.hypot(a[i],b[i])+1e-4;
      u[j]=(a[i]**2-b[i]**2)/scale; v[j]=2*a[i]*b[i]/scale;
    }
    const re=blur(u,nx,ny,2), im=blur(v,nx,ny,2);
    const mid=Math.floor(ny/2)*nx;
    function unwrap(j,k) {
      const theta=Math.atan2(im[j],re[j]);
      u[j]=theta+TAU*Math.round((u[k]-theta)/TAU);
    }
    u[mid]=Math.atan2(im[mid],re[mid]);
    for(let j=mid+1;j<mid+nx;j++) unwrap(j,j-1);
    for(let j=mid-1;j>=0;j--) unwrap(j,j+nx);
    for(let j=mid+nx;j<u.length;j++) unwrap(j,j-nx);
    for(let j=0;j<u.length;j++) {
      v[j]=Math.sin(u[j]/2); u[j]=Math.cos(u[j]/2);
    }
    function interpolate(data,x,y) {
      const xx=x/step, yy=y/step, ix=Math.floor(xx), iy=Math.floor(yy);
      const dx=xx-ix, dy=yy-iy, j=iy*nx+ix;
      const right=ix+1<nx?1:0, down=iy+1<ny?nx:0;
      return (1-dy)*((1-dx)*data[j]+dx*data[j+right])+
             dy*((1-dx)*data[j+down]+dx*data[j+down+right]);
    }
    return {u,v,interpolate};
  }

  function analyze(gray,w,h,s=scan(gray,w,h)) {
    if(!s || s.confidence<.018 || s.coverage<.15)
      throw Error('没有找到清晰的光栅。请框住斜线区域，或靠近书页重新拍照。');
    const p=s.period, c=fit(s,w,h), [fx,fy]=vector(p,s.angle);
    const n=w*h, r=Math.max(1,Math.round((p-1)/2));
    const bg=blur(gray,w,h,r), real=new Float32Array(n), imag=new Float32Array(n);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const i=y*w+x, u=x/w-.5, v=y/h-.5;
      const cycles=c ? u*(c[0]+u*(c[2]+u*c[5]+v*c[6])+v*(c[3]+v*c[7]))
                     + v*(c[1]+v*(c[4]+v*c[8])) : fx*x+fy*y;
      const d=gray[i]-bg[i];
      real[i]=d*Math.cos(TAU*cycles); imag[i]=-d*Math.sin(TAU*cycles);
    }
    const a=blur(real,w,h,r), b=blur(imag,w,h,r);
    const ref=reference(a,b,w,h,p), fine=Math.max(1,Math.round(p*.29));
    const ar=fine===r?a:blur(real,w,h,fine), br=fine===r?b:blur(imag,w,h,fine);
    for(let i=0;i<n;i++) bg[i]=Math.sqrt(a[i]*a[i]+b[i]*b[i]);
    const scale=blur(bg,w,h,Math.round(4*p),1);
    const sample=[];
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const i=y*w+x, u=ref.interpolate(ref.u,x,y), v=ref.interpolate(ref.v,x,y);
      const m=Math.max(1,scale[i]), re=.75*ar[i]+.25*a[i], im=.75*br[i]+.25*b[i];
      real[i]=(re*u+im*v)/m; imag[i]=(im*u-re*v)/m;
      if(i%31===0) sample.push(real[i]);
    }
    sample.sort((a,b)=>a-b);
    const median=sample[Math.floor(sample.length/2)];
    const gain=(median<0?-149:149)/Math.max(.5,Math.abs(median));
    return {w,h,real,imag,gain,period:p,angle:s.angle,fitted:!!c,tiles:s.group.length};
  }

  // Apply the difference from the fitted carrier, without refitting away user edits.
  function render(model,{period=model.period,angle=model.angle,phase=0,strength=100}={}) {
    const {w,h,real,imag,gain}=model;
    const [fx,fy]=vector(model.period,model.angle), [ax,ay]=vector(period,angle);
    const sign=ax*fx+ay*fy<0?-1:1;
    const dx=TAU*(sign*ax-fx), dy=TAU*(sign*ay-fy), g=gain*strength/100;
    const pixels=new Uint8ClampedArray(w*h);
    for(let y=0;y<h;y++) {
      const t=phase*PI/180+dy*(y-h/2)-dx*w/2;
      for(let x=0;x<w;x++) {
        const i=y*w+x, phi=t+dx*x;
        pixels[i]=128+g*(real[i]*Math.cos(phi)+imag[i]*Math.sin(phi));
      }
    }
    return pixels;
  }
  // A live request must not replace the static editor's cached model.
  function live(gray,w,h) {
    let sum=0,sq=0;
    for(let i=0;i<gray.length;i+=7) {
      sum+=gray[i]; sq+=gray[i]*gray[i];
    }
    const count=Math.ceil(gray.length/7), mean=sum/count;
    if(mean<32) return {hint:'光线太暗，请补光'};
    if(mean>232) return {hint:'画面过亮，请避开反光'};
    if(sq/count-mean*mean<100) return {hint:'斜线不清晰，请调整距离并保持稳定',retry:true};
    const s=scan(gray,w,h,4);
    if(!s || s.confidence<.027 || s.coverage<.42 || s.group.length<3)
      return {hint:'请让光栅铺满取景框，避开页边',retry:true};
    if(s.period<2.85) return {hint:'斜线太密，请靠近书页',retry:true};
    const model=analyze(gray,w,h,s);
    const {period,angle,gain,real}=model;
    const pixels=new Uint8ClampedArray(w*h);
    for(let i=0;i<pixels.length;i++) pixels[i]=128+gain*real[i];
    return {pixels,period,angle};
  }
  return {analyze,render,locate,live};
})();

if (typeof module!=='undefined') module.exports=Decoder;
if (typeof self!=='undefined' && typeof document==='undefined') {
  let model;
  self.onmessage=({data})=>{
    const {id,action,gray,w,h,settings}=data;
    try {
      if(action==='live') {
        const result=Decoder.live(gray,w,h);
        return self.postMessage({id,...result},result.pixels?[result.pixels.buffer]:[]);
      }
      if(action==='locate') return self.postMessage({id,box:Decoder.locate(gray,w,h)});
      if(action==='analyze') model=Decoder.analyze(gray,w,h);
      const pixels=Decoder.render(model,settings);
      const {period,angle,fitted}=model;
      self.postMessage({id,pixels,period,angle,fitted},[pixels.buffer]);
    } catch(e) { self.postMessage({id,error:e.message}); }
  };
}
