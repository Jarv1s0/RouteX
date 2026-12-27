import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import {
  ReactFlow,
  Controls,
  ReactFlowProvider,
  useReactFlow,
  useNodesInitialized,
  getNodesBounds,
  getViewportForBounds,
  applyNodeChanges,
  type NodeChange,
  type FitViewOptions
} from '@xyflow/react'
import { Button, Input, Spinner } from '@heroui/react'
import { ArrowDown, ArrowUp, Network, Pause, Play, RotateCcw, Search } from 'lucide-react'
import '@xyflow/react/dist/style.css'
import { useConnections } from '@renderer/hooks/use-connections'
import { useI18n } from '@renderer/i18n'
import { calcTraffic } from '@renderer/utils/calc'
import { CARD_STYLES } from '@renderer/utils/card-styles'
import { nodeTypes } from './CustomNodes'
import { edgeTypes } from './AnimatedEdge'
import {
  buildTopologyGraph,
  EMPTY_GRAPH,
  filterTopologyConnections,
  layoutTopologyGraph,
  mergeTopologyGraph,
  type TopologyGraph,
  type TopologyNode
} from './graph'

const REFRESH_INTERVAL = 250
const FIT_VIEW_PADDING = 0.03

// Refit on canvas resize or explicit requests, preserving the view during traffic updates.
function ViewportHelper({ fitKey, options }: { fitKey: string; options: FitViewOptions }) {
  const { fitView, viewportInitialized } = useReactFlow()
  const initialized = useNodesInitialized()
  const fittedRequest = useRef<string | null>(null)
  useEffect(() => {
    if (!initialized || !viewportInitialized || fittedRequest.current === fitKey) return
    const frame = requestAnimationFrame(() => {
      fittedRequest.current = fitKey
      void fitView(options)
    })
    return () => cancelAnimationFrame(frame)
  }, [fitKey, fitView, initialized, options, viewportInitialized])
  return null
}

function TopologyMapInner() {
  const { connections, loading } = useConnections()
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [pausedSnapshot, setPausedSnapshot] = useState<ControllerConnectionDetail[] | null>(null)
  const paused = pausedSnapshot !== null
  const source = pausedSnapshot ?? connections
  const filtered = useMemo(
    () => filterTopologyConnections(source, deferredQuery),
    [source, deferredQuery]
  )
  const [graph, setGraph] = useState<TopologyGraph>(EMPTY_GRAPH)
  const graphRef = useRef(EMPTY_GRAPH)
  const latestConnections = useRef(filtered)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastCommit = useRef(0)
  const previousQuery = useRef(deferredQuery)
  const [fitRequest, setFitRequest] = useState(0)
  const canvasRef = useRef<HTMLDivElement>(null)
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 })
  const canvasSizeRef = useRef(canvasSize)
  const layoutAppliedWithCanvas = useRef(false)

  const onNodesChange = useCallback((changes: NodeChange<TopologyNode>[]) => {
    // Controlled nodes must retain React Flow's measured dimensions.
    const next = { ...graphRef.current, nodes: applyNodeChanges(changes, graphRef.current.nodes) }
    graphRef.current = next
    setGraph(next)
  }, [])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const measure = () => {
      const width = canvas.clientWidth
      const height = canvas.clientHeight
      canvasSizeRef.current = { width, height }
      setCanvasSize((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height }
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])

  const initialViewport = useMemo(() => {
    if (!graph.nodes.length || !canvasSize.width || !canvasSize.height) return null
    return getViewportForBounds(
      getNodesBounds(graph.nodes),
      canvasSize.width,
      canvasSize.height,
      0,
      1,
      FIT_VIEW_PADDING
    )
  }, [canvasSize, graph.nodes])
  const minimumZoom = Math.min(0.05, initialViewport?.zoom ?? 0.05)
  const fitOptions = useMemo<FitViewOptions>(
    () => ({
      padding: FIT_VIEW_PADDING,
      minZoom: minimumZoom,
      maxZoom: 1,
      duration: 0
    }),
    [minimumZoom]
  )

  const getAspectRatio = useCallback(() => {
    const { width, height } = canvasSizeRef.current
    return width > 0 && height > 0 ? width / height : undefined
  }, [])

  const commitGraph = useCallback(() => {
    pending.current = null
    const next = buildTopologyGraph(latestConnections.current)
    const previous = graphRef.current
    const aspectRatio = getAspectRatio()
    if (aspectRatio && next.nodes.length) {
      layoutAppliedWithCanvas.current = true
    }
    const updated =
      next.structureKey === previous.structureKey
        ? mergeTopologyGraph(previous, next)
        : layoutTopologyGraph(next, previous, aspectRatio)
    graphRef.current = updated
    lastCommit.current = Date.now()
    setGraph(updated)
  }, [getAspectRatio])

  useEffect(() => {
    if (
      layoutAppliedWithCanvas.current ||
      !canvasSize.width ||
      !canvasSize.height ||
      !graphRef.current.nodes.length
    ) {
      return
    }
    layoutAppliedWithCanvas.current = true
    const next = layoutTopologyGraph(
      graphRef.current,
      EMPTY_GRAPH,
      canvasSize.width / canvasSize.height
    )
    graphRef.current = next
    setGraph(next)
  }, [canvasSize.height, canvasSize.width])

  useEffect(() => {
    latestConnections.current = filtered
    const searchChanged = previousQuery.current !== deferredQuery
    previousQuery.current = deferredQuery
    const elapsed = Date.now() - lastCommit.current
    if (searchChanged || !filtered.length || elapsed >= REFRESH_INTERVAL) {
      if (pending.current !== null) clearTimeout(pending.current)
      commitGraph()
      if (searchChanged) setFitRequest((value) => value + 1)
    } else if (pending.current === null) {
      pending.current = setTimeout(commitGraph, REFRESH_INTERVAL - elapsed)
    }
  }, [commitGraph, deferredQuery, filtered])

  useEffect(
    () => () => {
      if (pending.current !== null) clearTimeout(pending.current)
    },
    []
  )

  const rearrange = () => {
    if (pending.current !== null) clearTimeout(pending.current)
    pending.current = null
    const next = layoutTopologyGraph(
      mergeTopologyGraph(graphRef.current, buildTopologyGraph(latestConnections.current)),
      EMPTY_GRAPH,
      getAspectRatio()
    )
    graphRef.current = next
    lastCommit.current = Date.now()
    setGraph(next)
    setFitRequest((value) => value + 1)
  }
  const hasGraph = graph.nodes.length > 0
  const waiting =
    (loading && !source.length && !paused) ||
    (filtered.length > 0 && (!hasGraph || !initialViewport))
  const processCount = graph.nodes.filter((node) => node.type === 'source').length

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      <div className="px-2.5 pt-2.5 pb-1.5">
        <div
          className={`flex flex-wrap items-center gap-x-2.5 gap-y-1.5 ${CARD_STYLES.GLASS_TOOLBAR}`}
        >
          <div className="flex shrink-0 items-center gap-x-3 px-1 text-xs text-foreground/75">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-1.5 w-1.5 rounded-full ${paused ? 'bg-warning' : waiting ? 'bg-default-400' : 'bg-success'}`}
              />
              {t(paused ? 'topology.paused' : waiting ? 'topology.loading' : 'topology.live')}
            </span>
            <span className="tabular-nums">
              {t('topology.connections', { count: graph.connectionCount })}
            </span>
            <span className="tabular-nums">{t('topology.processes', { count: processCount })}</span>
          </div>
          <div className="hidden md:block w-[1px] h-4 bg-default-200/50 dark:bg-white/10" />
          <Input
            aria-label={t('topology.search')}
            placeholder={t('topology.search')}
            value={query}
            onValueChange={setQuery}
            isClearable
            onClear={() => setQuery('')}
            variant="flat"
            size="sm"
            startContent={<Search className="h-3.5 w-3.5 shrink-0 text-foreground/60" aria-hidden />}
            className="min-w-[200px] flex-1"
            classNames={{
              ...CARD_STYLES.GLASS_INPUT,
              input: 'text-xs text-foreground'
            }}
          />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-2.5 px-0.5 text-xs text-foreground/75 tabular-nums">
              <span
                className="inline-flex min-w-[72px] shrink-0 items-center gap-1 whitespace-nowrap"
                title={t('connections.column.downloadSpeed')}
              >
                <ArrowDown className="h-3.5 w-3.5 shrink-0 text-[var(--rt-traffic-down)]" aria-hidden />
                {calcTraffic(graph.downloadSpeed)}/s
              </span>
              <span
                className="inline-flex min-w-[72px] shrink-0 items-center gap-1 whitespace-nowrap"
                title={t('connections.column.uploadSpeed')}
              >
                <ArrowUp className="h-3.5 w-3.5 shrink-0 text-[var(--rt-traffic-up)]" aria-hidden />
                {calcTraffic(graph.uploadSpeed)}/s
              </span>
            </span>
            <div className="w-[1px] h-4 bg-default-200/50 dark:bg-white/10" />
            <div className="flex items-center gap-1">
              <Button
                size="sm"
                isIconOnly
                variant="light"
                className={
                  paused
                    ? `bg-warning/15 text-warning hover:bg-warning/20 dark:bg-warning/20 dark:hover:bg-warning/25 ${CARD_STYLES.GLASS_TOOLBAR_BUTTON}`
                    : CARD_STYLES.TOOLBAR_ICON_BUTTON
                }
                aria-label={t(paused ? 'connections.resume' : 'connections.pause')}
                title={t(paused ? 'connections.resume' : 'connections.pause')}
                onPress={() => setPausedSnapshot(paused ? null : connections)}
                aria-pressed={paused}
              >
                {paused ? (
                  <Play className="text-[14px]" aria-hidden />
                ) : (
                  <Pause className="text-[14px]" aria-hidden />
                )}
              </Button>
              <Button
                size="sm"
                isIconOnly
                variant="light"
                isDisabled={!hasGraph}
                className={CARD_STYLES.TOOLBAR_ICON_BUTTON}
                aria-label={t('topology.rearrange')}
                title={t('topology.rearrange')}
                onPress={rearrange}
              >
                <RotateCcw className="text-[14px]" aria-hidden />
              </Button>
            </div>
          </div>
        </div>
      </div>
      <div ref={canvasRef} className="relative min-h-0 flex-1" aria-label={t('page.map.title')}>
        {waiting ? (
          <div
            className="flex h-full items-center justify-center gap-2 text-sm text-foreground/75"
            role="status"
          >
            <Spinner size="sm" />
            {t('topology.loading')}
          </div>
        ) : !hasGraph || !initialViewport ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
            <Network className="mb-1 h-8 w-8 text-foreground/50" aria-hidden />
            <span className="text-sm font-medium text-foreground/85">
              {t(deferredQuery.trim() ? 'topology.noResults' : 'connections.emptyActive')}
            </span>
            <span className="text-xs text-foreground/65">
              {t(deferredQuery.trim() ? 'topology.noResultsHint' : 'topology.emptyHint')}
            </span>
          </div>
        ) : (
          <ReactFlow
            nodes={graph.nodes}
            onNodesChange={onNodesChange}
            edges={graph.edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            defaultViewport={initialViewport}
            minZoom={minimumZoom}
            maxZoom={2}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            nodesFocusable={false}
            edgesFocusable={false}
            defaultEdgeOptions={{ type: 'traffic', interactionWidth: 0 }}
            proOptions={{ hideAttribution: true }}
            ariaLabelConfig={{
              'controls.zoomIn.ariaLabel': t('topology.zoomIn'),
              'controls.zoomOut.ariaLabel': t('topology.zoomOut'),
              'controls.fitView.ariaLabel': t('topology.fitView')
            }}
          >
            <ViewportHelper
              fitKey={`${fitRequest}:${canvasSize.width}:${canvasSize.height}`}
              options={fitOptions}
            />
            <Controls
              position="bottom-right"
              showInteractive={false}
              orientation="horizontal"
              fitViewOptions={fitOptions}
              aria-label={t('topology.controls')}
              className="topology-controls"
            />
          </ReactFlow>
        )}
      </div>
    </div>
  )
}

export default function TopologyMap() {
  return (
    <ReactFlowProvider>
      <TopologyMapInner />
    </ReactFlowProvider>
  )
}
