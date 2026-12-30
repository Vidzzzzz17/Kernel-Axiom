type Rect={x:number;y:number;width:number;height:number};
type Point={x:number;y:number};
export function coversPoint(rect:Rect,point:Point,padding=8):boolean {
  return point.x>=rect.x-padding&&point.x<rect.x+rect.width+padding&&point.y>=rect.y-padding&&point.y<rect.y+rect.height+padding;
}
export function overlayCorners(area:Rect,size:{width:number;height:number}):Point[] {
  if(area.width<size.width||area.height<size.height)return [];
  const x=area.x+Math.min(12,(area.width-size.width)/2);
  const y=area.y+Math.min(12,(area.height-size.height)/2);
  const right=area.x+area.width-size.width-(x-area.x),bottom=area.y+area.height-size.height-(y-area.y);
  return [{x:right,y},{x,y},{x:right,y:bottom},{x,y:bottom}].map(p=>({x:Math.round(p.x),y:Math.round(p.y)}));
}
export function findOverlayPosition(bounds:Rect,workAreas:Rect[],point:Point):Point|null {
  if(!coversPoint(bounds,point))return {x:bounds.x,y:bounds.y};
  for(const area of workAreas)for(const candidate of overlayCorners(area,bounds)){
    if(!coversPoint({...bounds,...candidate},point))return candidate;
  }
  return null;
}
