import { describe, expect, it } from 'vitest'
import { resolveRouteSEO } from './seo'

describe('resolveRouteSEO', () => {
  it('resolve título e descrição para rotas conhecidas com nome do dono', () => {
    const seo = resolveRouteSEO('/faturas', 'Thiago')
    expect(seo.title).toBe('Faturas · FinAssist de Thiago')
    expect(seo.description).toContain('cartões de crédito')
    expect(seo.path).toBe('/faturas')
  })

  it('resolve rota raiz sem dono', () => {
    const seo = resolveRouteSEO('/')
    expect(seo.title).toBe('Painel · FinAssist')
    expect(seo.path).toBe('/')
  })

  it('normaliza barra final e rotas desconhecidas com fallback seguro', () => {
    const known = resolveRouteSEO('/transacoes/')
    expect(known.title).toBe('Transações · FinAssist')
    const unknown = resolveRouteSEO('/desconhecida')
    expect(unknown.title).toContain('FinAssist')
    expect(unknown.description.length).toBeGreaterThan(20)
  })
})
