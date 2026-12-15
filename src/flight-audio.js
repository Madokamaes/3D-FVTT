// Generate a seamless stereo air bed once, after Web Audio has been unlocked.
// A shared low band keeps the centre stable, with independent turbulence at
// the edges. No downloads or repeated trigger on individual keyboard steps.
export function windBuffer(context) {
  const rate = 24000, length = rate*6, overlap = 3600;
  const buffer = context.createBuffer(2,length,rate);
  let seed = 417;
  const white = () => { seed = (Math.imul(seed,1664525)+1013904223)>>>0; return seed/2147483648-1; };
  const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
  let bass=0, rumble=0, mid=0, l=0, r=0, breath=0;
  let flutter=0, gust=0, low=0, band=0, air=0, edge=0;
  for (let i=0; i<length+overlap; i++) {
    const n=white();
    bass += .052*(n-bass);
    rumble += .016*(bass-rumble);
    mid += .28*(n-mid);
    l += .34*(white()-l);
    r += .34*(white()-r);
    // Two broad, slowly moving resonances keep a long straight pass from
    // sounding like constant hiss. Crossfade the turbulence with the loop.
    flutter += .0018*(white()-flutter);
    breath += .00036*(flutter-breath);
    gust += .00015*(breath-gust);
    const f=.146+Math.max(-.046,Math.min(.046,3.4*gust));
    low+=f*band;
    band+=f*(n-low-.36*band);
    const g=.39+Math.max(-.115,Math.min(.115,6*breath));
    air+=g*edge;
    edge+=g*(n-air-.6*edge);
    const body=1.22*(bass-rumble)+.25*(mid-bass)+.13*band+.059*edge;
    const amplitude = Math.max(.46, Math.min(.97,.71+breath*10+flutter*1.4));
    const j = i%length, mix = i<length ? 1 : 1-j/overlap;
    left[j] += ((body+.20*l)*amplitude-left[j])*mix;
    right[j] += ((body+.20*r)*amplitude-right[j])*mix;
  }
  return buffer;
}

export function windParameters({intensity,turn,rise,attenuation,pan}) {
  const rush = Math.min(1,intensity+.25*Math.abs(turn)+.13*Math.max(0,-rise));
  return {
    gain:attenuation*(.49*rush+.19*Math.abs(turn)),
    frequency:520+3150*rush+800*Math.abs(turn),
    rate:.78+intensity*.28-rise*.095,
    pan:Math.max(-.85,Math.min(.85,pan-.18*turn))
  };
}
