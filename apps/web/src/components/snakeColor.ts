export function getSnakeColors(name: string) {
  return name.includes('Player_1')
    ? { fill: '#2563EB', text: '#FFFFFF' }
    : { fill: '#EA580C', text: '#18181B' };
}
