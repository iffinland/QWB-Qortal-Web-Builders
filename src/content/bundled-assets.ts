/**
 * Images shipped inside the app archive, addressed by a permanent key.
 *
 * Saved content stores `asset:<key>`, never the built file name: that name
 * carries a content hash, so a later build could no longer find the file.
 */

import graduation from '../assets/illustrations/undraw_Graduation_re_gthn.png';
import redesign from '../assets/illustrations/undraw_Redesign_feedback_re_jvm0.png';
import remoteDesign from '../assets/illustrations/undraw_Remote_design_team_re_urdx.png';
import logoFull from '../assets/brand/qwb-logo-full.jpg';
import iconMark from '../assets/brand/qwb-icon-512.png';

const ASSETS: Readonly<Record<string, { readonly url: string; readonly file: string }>> = {
  'asset:logo': { url: logoFull, file: 'qwb-logo-full' },
  'asset:mark': { url: iconMark, file: 'qwb-icon-512' },
  'asset:planning': { url: remoteDesign, file: 'undraw_Remote_design_team_re_urdx' },
  'asset:design': { url: redesign, file: 'undraw_Redesign_feedback_re_jvm0' },
  'asset:handover': { url: graduation, file: 'undraw_Graduation_re_gthn' },
};

/** Resolves a key, or a built file name saved by version 0.1, to the current file. */
export function bundledAssetUrl(src: string): string {
  const direct = ASSETS[src];
  if (direct !== undefined) return direct.url;
  const legacy = Object.values(ASSETS).find((asset) => src.includes(asset.file));
  return legacy?.url ?? src;
}
