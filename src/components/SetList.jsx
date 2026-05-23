/**
 * SetList — drag-and-drop ordered list of tracks in the current set.
 *
 * Uses @dnd-kit for drag-and-drop. The key pattern here:
 *   1. DndContext handles all drag events at the list level.
 *   2. SortableContext tells dnd-kit the IDs and strategy (vertical list).
 *   3. Each item is wrapped in a SortableTrackCard that calls useSortable().
 *   4. useSortable gives us: transform (CSS offset while dragging),
 *      listeners (pointer events for the drag handle), and isDragging state.
 *
 * Compatibility badges compare each track against the one immediately before
 * it in the set — the most relevant relationship for harmonic mixing.
 */

import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'

import TrackCard from './TrackCard'
import { checkCompatibility } from '../utils/camelot'

// ─── Sortable wrapper ─────────────────────────────────────────────────────────

function SortableTrackCard({ track, onRemove, compatibility }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: track.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    // Raise the dragging card above its siblings
    zIndex: isDragging ? 10 : undefined,
    position: isDragging ? 'relative' : undefined,
  }

  return (
    <div ref={setNodeRef} style={style}>
      <TrackCard
        track={track}
        variant="set"
        onRemove={onRemove}
        compatibility={compatibility}
        dragHandleListeners={listeners}
        dragHandleAttributes={attributes}
        isDragging={isDragging}
      />
    </div>
  )
}

// ─── SetList ──────────────────────────────────────────────────────────────────

export default function SetList({ tracks, onRemove, onReorder }) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      // Require a small drag distance before activating, to avoid
      // accidental drags when the user means to click the remove button.
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  function handleDragEnd(event) {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = tracks.findIndex(t => t.id === active.id)
    const newIndex = tracks.findIndex(t => t.id === over.id)
    onReorder(arrayMove(tracks, oldIndex, newIndex))
  }

  if (tracks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center select-none">
        <p className="text-slate-500 text-sm">
          Search for tracks and add them to your set
        </p>
      </div>
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext
        items={tracks.map(t => t.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="space-y-2">
          {tracks.map((track, index) => {
            const prev = tracks[index - 1]
            const compatibility =
              prev?.camelotCode && track.camelotCode
                ? checkCompatibility(prev.camelotCode, track.camelotCode)
                : null

            return (
              <SortableTrackCard
                key={track.id}
                track={track}
                onRemove={onRemove}
                compatibility={compatibility}
              />
            )
          })}
        </div>
      </SortableContext>
    </DndContext>
  )
}
