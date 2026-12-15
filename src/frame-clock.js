// Scheduling remainder belongs to the frame limiter, never to animation time.
// A separate wall-clock timestamp prevents counting it again on the next frame.
export class FrameClock {
  constructor(fps=60){this.step=1000/fps;this.reset(0);}
  reset(time){this.scheduled=time;this.rendered=time;}
  tick(time){
    if(!Number.isFinite(time)||time<this.rendered)return null;
    const since=time-this.scheduled;
    if(since<this.step-.5)return null;
    const dt=Math.min((time-this.rendered)/1000,.1);
    this.rendered=time;
    // Account for the tolerance without a nearly-one-frame modulo residue.
    this.scheduled+=Math.max(1,Math.floor((since+.5)/this.step))*this.step;
    return dt;
  }
}
