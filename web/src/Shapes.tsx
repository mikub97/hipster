import type { Shape } from './layout'

const ANCHORS = { left: 'start', center: 'middle', right: 'end' } as const

/** Rysuje na ekranie te same kształty, z których powstaje PDF. */
export function Shapes({ shapes }: { shapes: Shape[] }) {
  return (
    <>
      {shapes.map((shape) => {
        if (shape.kind === 'rect')
          return <rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.radius} fill={shape.fill ?? 'none'} stroke={shape.stroke} stroke-width={shape.lineWidth} />
        if (shape.kind === 'line')
          return <line x1={shape.x1} y1={shape.y1} x2={shape.x2} y2={shape.y2} stroke={shape.color} stroke-width={shape.lineWidth} stroke-dasharray={shape.dashed ? '2 1.5' : undefined} />
        if (shape.kind === 'qr')
          return <path d={shape.bars.map(([col, row, length]) => `M${shape.x + col * shape.module} ${shape.y + row * shape.module}h${length * shape.module}v${shape.module}h${-length * shape.module}z`).join('')} />
        if (shape.kind === 'path') return <path d={shape.d} fill={shape.fill} transform={`translate(${shape.x} ${shape.y}) scale(${shape.scale})`} />
        return <text x={shape.x} y={shape.y} font-size={shape.size} font-family={['', '-jp', '-kr'].map((end) => `karta-${shape.font}${end}`).join()} fill={shape.color} text-anchor={ANCHORS[shape.align]}>{shape.text}</text>
      })}
    </>
  )
}
