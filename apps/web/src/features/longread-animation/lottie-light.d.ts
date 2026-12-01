declare module 'lottie-web/build/player/lottie_light.js' {
  import type { AnimationConfigWithData, AnimationItem } from 'lottie-web';
  const lottie: { loadAnimation: (config: AnimationConfigWithData<'svg'>) => AnimationItem };
  export default lottie;
}
