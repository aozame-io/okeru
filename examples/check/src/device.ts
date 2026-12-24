const { userAgent, maxTouchPoints } = navigator;

/** iPad は Mac だと名乗る */
export const isApple =
  /iPhone|iPad|iPod/u.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1);
export const isAndroid = userAgent.includes('Android');
