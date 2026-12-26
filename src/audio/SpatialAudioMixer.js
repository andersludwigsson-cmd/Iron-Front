/** Camera-relative stereo mix for combat events. Pure geometry can be tested in Node. */
class SpatialAudioMixer {
  /** World x/y becomes screen-left/screen-right as camera pans. */
  mix(x,y,listener,viewport) {
    const z=Math.max(.25,listener.z||1);
    const halfW=Math.max(120,viewport.w/(2*z));
    const halfH=Math.max(110,viewport.h/(2*z));
    const nx=(x-listener.x)/halfW,ny=(y-listener.y)/halfH;
    const radial=Math.hypot(nx*.90,ny*1.08);
    const offscreen=Math.max(Math.abs(nx),Math.abs(ny));
    const near=1/(1+Math.pow(radial/1.10,2.5));
    const falloff=offscreen>1?Math.exp(-(offscreen-1)*1.65):1;
    const volume=Math.max(0,Math.min(1,near*falloff));
    // A shot at the edge of the viewport should be obviously left/right.
    // Limiting to .98 leaves a trace of the opposite channel for headphones.
    const pan=Math.max(-.98,Math.min(.98,nx*.94));
    const cutoff=Math.max(1150,Math.min(14000,14000/(1+.62*radial*radial)));
    return {pan,volume,cutoff,radial};
  }

  /** Connect a mono SFX voice to a stereo node, using equal-power gains on older Safari. */
  route(context,input,pan) {
    const p=Math.max(-.98,Math.min(.98,Number.isFinite(pan)?pan:0));
    if(typeof context.createStereoPanner==='function') {
      const node=context.createStereoPanner();
      node.pan.value=p;
      input.connect(node);
      return {tail:node,nodes:[node],mode:'stereo-panner'};
    }
    if(typeof context.createChannelMerger==='function' && typeof context.createGain==='function') {
      const left=context.createGain(),right=context.createGain(),merger=context.createChannelMerger(2);
      const theta=(p+1)*Math.PI/4;
      left.gain.value=Math.cos(theta);right.gain.value=Math.sin(theta);
      input.connect(left);input.connect(right);
      left.connect(merger,0,0);right.connect(merger,0,1);
      return {tail:merger,nodes:[left,right,merger],mode:'equal-power-fallback'};
    }
    // Extremely old engines: retain audio instead of muting it.
    return {tail:input,nodes:[],mode:'mono-fallback'};
  }
}

export { SpatialAudioMixer };
