// All dimensions are metres, shared by the shell, cutout and planting mask.
export const TUNNEL_CEILING=4.85,TUNNEL_ROOF=5.2;
export function tunnelBore(row,roadHalf){
  const narrow=row.cycle||row.subclass==='cycleway'||row.roadClass==='path'||row.roadClass==='track';
  const inner=roadHalf+(narrow?.75:0);
  return {inner,outer:inner+(narrow?.65:1.35)};
}
