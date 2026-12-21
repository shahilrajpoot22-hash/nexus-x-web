import { useMemo } from 'react'
import katex from 'katex'

interface MathFormulaProps {
  tex: string
  display?: boolean
  className?: string
  ariaLabel?: string
}

export function MathFormula({ tex, display = false, className, ariaLabel }: MathFormulaProps) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(tex, {
        displayMode: display,
        throwOnError: false,
        strict: 'ignore',
      })
    } catch {
      return tex
    }
  }, [tex, display])

  return (
    <span
      className={className}
      aria-label={ariaLabel}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
