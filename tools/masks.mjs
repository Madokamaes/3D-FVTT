import { createHash } from 'node:crypto';

// Original grayscale animation atlases, generated without source textures.
export function makeMasks() {
  const { abs, atan2, cos, exp, hypot, max, min, sin, PI } = Math;
  const grid = 4, tileSize = 64, width = grid * tileSize;
  const line = (d, w) => exp(-((d / w) ** 2));
  const names = ['sigil','ripple','aura','flame','smoke','vortex','lightning','flare'];
  return Object.fromEntries(names.map(name => {
    const pixels = Buffer.alloc(width * width);
    for (let i = 0; i < pixels.length; i++) {
      const u = i % width, v = Math.floor(i / width);
      const t = (Math.floor(v / tileSize) * grid + Math.floor(u / tileSize)) / (grid * grid);
      const phase = 2 * PI * t;
      const x = (u % tileSize + .5) / tileSize * 2 - 1;
      const y = 1 - (v % tileSize + .5) / tileSize * 2;
      const r = hypot(x,y), a = atan2(y,x);
      const wave = sin(9*x + phase + 3*cos(5*y-phase)) * cos(8*y - phase + 2*sin(x*6));
      const edge = min(1,max(0,(1-r)*5));
      const bolt = x - .13*sin(y*8+phase) - .06*sin(y*21-phase) - .03*cos(y*53+phase);
      let light;
      switch (name) {
        case 'sigil': light = line(r-.78,.025) + line(r-.65,.04)*(.6+.4*cos(32*a-phase))
          + line(r-.42-.14*cos(6*a+phase),.033) + .55*line(r-.16,.02); break;
        case 'ripple': light = line(r-.08-.85*t,.045)*(1-t) + .35*line(r-.54*t,.08); break;
        case 'vortex': light = line(sin(3*a+10*r-phase),.29)*line(r-.55,.3); break;
        case 'lightning': light = line(bolt,.035) + .24*line(bolt,.17); break;
        case 'smoke': light = (.36+.22*wave)*line(r+.08*wave,.64); break;
        case 'flame': light = line(x+.12*wave,.08+.32*(1-y))*line(y+.3+.24*wave,.57); break;
        case 'flare': light = line(r,.21)+(.6+.25*sin(phase))*line(x*y,.012)*line(r,.55); break;
        case 'aura': light = .24+.15*wave+.27*line(r-.63-.08*sin(phase+4*a),.14); break;
      }
      pixels[i] = Math.round(255 * min(1, light * edge));
    }
    const runs = [];
    for (let i=0; i<pixels.length;) {
      let end=i+1;
      while (end<pixels.length && end-i<255 && pixels[end]===pixels[i]) end++;
      runs.push(end-i,pixels[i]);
      i=end;
    }
    return [name,{width,height:width,grid,tileSize,frames:grid*grid,rle:Buffer.from(runs).toString('base64'),
      sha256:createHash('sha256').update(pixels).digest('hex')}];
  }));
}
