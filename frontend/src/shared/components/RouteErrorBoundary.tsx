import { Component, type ReactNode } from 'react'

interface Props {
  resetKey: string
  children: ReactNode
}

interface State {
  failed: boolean
}

const RELOAD_KEY = 'finassist-chunk-reload'

function isChunkError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err)
  return /dynamically imported module|importing a module script|chunk|Loading CSS chunk/i.test(msg)
}

/** Evita tela preta se uma rota falhar ao carregar (ex.: chunk antigo após atualização do app). */
export class RouteErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    if (isChunkError(error)) {
      try {
        if (!sessionStorage.getItem(RELOAD_KEY)) {
          sessionStorage.setItem(RELOAD_KEY, '1')
          window.location.reload()
          return
        }
      } catch {
        // segue para o botão de recarregar
      }
    }
  }

  componentDidUpdate(prevProps: Props) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false })
    }
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="state error" role="alert">
          Não foi possível abrir esta tela. O app pode ter sido atualizado agora há pouco.
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              try {
                sessionStorage.removeItem(RELOAD_KEY)
              } catch {
                // ignora
              }
              window.location.reload()
            }}
          >
            Recarregar
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
