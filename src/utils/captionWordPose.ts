import type {CaptionStyleConfig} from '../types/studio';

/** One word's visual pose. Does not modify caption text, word timing, or chunk boundaries. */
export function captionWordPose(animation:CaptionStyleConfig['wordAnimation'],index:number,activeIndex:number){
 const active=index===activeIndex,future=index>activeIndex;
 let scale=1,lift=0,opacity=1,visible=true,reserveScale=false;
 switch(animation){
  case 'pop-scale':scale=active?1.1:1;opacity=future?.78:1;reserveScale=true;break;
  case 'karaoke-pill':scale=active?1.03:1;opacity=future?.82:1;break;
  case 'bounce-lift':scale=active?1.06:1;lift=active?-4:0;opacity=future?.76:1;reserveScale=true;break;
  case 'glow-pulse':scale=active?1.05:1;opacity=future?.72:1;reserveScale=true;break;
  case 'type-reveal':visible=!future;opacity=visible?1:0;break;
  case 'fade-smooth':opacity=active?1:future?.65:.94;break;
 }
 return {active,visible,scale,lift,opacity,reserveScale};
}
