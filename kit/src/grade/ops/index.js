// The grade catalogue, in add-list order. Import order is display order.
import * as tone from './tone.js';
import * as dyncon from './dyncon.js';
import * as colour from './colour.js';
import * as sharpen from './sharpen.js';
import * as vignette from './vignette.js';
import * as bw from './bw.js';
import * as splittone from './splittone.js';
import * as colortable from './colortable.js';
import * as crossproc from './crossproc.js';
import * as bleach from './bleach.js';
import * as vintage from './vintage.js';
import * as antique from './antique.js';
import * as filmgrain from './filmgrain.js';
import * as texture from './texture.js';
import * as border from './border.js';
import * as glow from './glow.js';
import * as sunshine from './sunshine.js';
import * as sunflare from './sunflare.js';
import * as hdr from './hdr.js';
import * as lensblur from './lensblur.js';
import * as motionblur from './motionblur.js';
import * as radialblur from './radialblur.js';
import * as blur from './blur.js';
import * as splitfield from './splitfield.js';
import * as weather from './weather.js';
import * as photo from './photo.js';
import * as selective from './selective.js';
import * as invert from './invert.js';

export const OPS = {
  'tone': tone.spec,
  'dyncon': dyncon.spec,
  'colour': colour.spec,
  'sharpen': sharpen.spec,
  'vignette': vignette.spec,
  'bw': bw.spec,
  'splittone': splittone.spec,
  'colortable': colortable.spec,
  'crossproc': crossproc.spec,
  'bleach': bleach.spec,
  'vintage': vintage.spec,
  'antique': antique.spec,
  'filmgrain': filmgrain.spec,
  'texture': texture.spec,
  'border': border.spec,
  'glow': glow.spec,
  'sunshine': sunshine.spec,
  'sunflare': sunflare.spec,
  'hdr': hdr.spec,
  'lensblur': lensblur.spec,
  'motionblur': motionblur.spec,
  'radialblur': radialblur.spec,
  'blur': blur.spec,
  'splitfield': splitfield.spec,
  'weather': weather.spec,
  'photo': photo.spec,
  'selective': selective.spec,
  'invert': invert.spec,
};

export const FRAGS = {
  'tone': tone.frag,
  'dyncon': dyncon.frag,
  'colour': colour.frag,
  'sharpen': sharpen.frag,
  'vignette': vignette.frag,
  'bw': bw.frag,
  'splittone': splittone.frag,
  'colortable': colortable.frag,
  'crossproc': crossproc.frag,
  'bleach': bleach.frag,
  'vintage': vintage.frag,
  'antique': antique.frag,
  'filmgrain': filmgrain.frag,
  'texture': texture.frag,
  'border': border.frag,
  'glow': glow.frag,
  'sunshine': sunshine.frag,
  'sunflare': sunflare.frag,
  'hdr': hdr.frag,
  'lensblur': lensblur.frag,
  'motionblur': motionblur.frag,
  'radialblur': radialblur.frag,
  'blur': blur.frag,
  'splitfield': splitfield.frag,
  'weather': weather.frag,
  'photo': photo.frag,
  'selective': selective.frag,
  'invert': invert.frag,
};
