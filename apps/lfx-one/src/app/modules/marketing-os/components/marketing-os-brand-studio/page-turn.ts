// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

/** Clip the old leaf at the crease and reflect its reverse (the destination page)
 * across that same line. Both faces keep their real, scrollable HTML. */
export function animatePageTurn(book: HTMLElement, forward: boolean): Animation[] {
  const previous = book.querySelector<HTMLElement>('.leaving');
  const current = book.querySelector<HTMLElement>('.arriving');
  if (!previous || !current || !book.animate) return [];

  const stacked = current.children[0].getBoundingClientRect().top !== current.children[1].getBoundingClientRect().top;
  const face = stacked ? previous : previous.children[forward ? 1 : 0];
  const back = stacked ? null : current.children[forward ? 0 : 1];
  const { clientWidth: width, clientHeight: height } = face;
  if (!width || !height) return [];

  const timing: KeyframeAnimationOptions = { duration: stacked ? 360 : 560, easing: 'cubic-bezier(.32,0,.19,1)', fill: 'both' };
  const side = forward ? 1 : -1;
  const clip = (top: number, bottom: number, left: boolean) => {
    const edge = left ? 0 : 100;
    return `polygon(${edge}% 0, ${top}% 0, ${bottom}% 100%, ${edge}% 100%)`;
  };
  const frontFrames: Keyframe[] = [];
  const backFrames: Keyframe[] = [];
  const lightFrames: Keyframe[] = [];
  // The bottom corner lifts first. The crease straightens as the page lands.
  for (let frame = 0; frame <= 24; frame++) {
    const progress = frame / 24;
    const lift = Math.sin(Math.PI * progress);
    const distance = (1 - progress) * width;
    const tilt = lift * Math.min(width * 0.07, height * 0.055);
    const angle = Math.atan2(2 * tilt, height);
    const top = (100 * (distance + tilt)) / width;
    const bottom = (100 * (distance - tilt)) / width;
    frontFrames.push({ clipPath: clip(forward ? top : 100 - top, forward ? bottom : 100 - bottom, forward) });
    const shift = 2 * distance * Math.cos(angle);
    backFrames.push({
      clipPath: clip(forward ? 100 - top : top, forward ? 100 - bottom : bottom, forward),
      transform: `translate(${side * shift * Math.cos(angle)}px, ${shift * Math.sin(angle)}px) rotate(${side * 2 * angle}rad)`,
    });
    lightFrames.push({
      opacity: Math.min(1, lift * 3),
      transform: `translateX(${side * (stacked ? distance - width : -distance)}px) rotate(${side * (stacked ? angle : -angle)}rad)`,
    });
  }
  const animations = [face.animate(frontFrames, timing)];
  if (back) {
    animations.push(back.animate(backFrames, timing));
  }
  const light = back ? back.querySelector('.fold-light') : book.querySelector('.stacked-fold .fold-light');
  if (light) animations.push(light.animate(lightFrames, timing));
  return animations;
}
