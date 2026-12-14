import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'

// Load data from the API; re-runs when `deps` change. Returns { data, loading, error, reload }.
export function useApi(path, params, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null })
  const paramsRef = useRef(params)
  paramsRef.current = params

  const load = useCallback(async () => {
    if (!path) return
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await api(path, { params: paramsRef.current })
      setState({ data, loading: false, error: null })
    } catch (e) {
      setState({ data: null, loading: false, error: e.message })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps])

  useEffect(() => { load() }, [load])
  return { ...state, reload: load }
}

export function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}
