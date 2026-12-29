export interface Point {
  x: number
  y: number
}

export interface Box extends Point {
  width: number
  height: number
}

/** What a comment points at: a whole element, or text selected inside it. */
export interface Target {
  kind: 'element' | 'text'
  tag: string
  selector: string
  /** Text the page shows there: the element's own, or the selected part. */
  text: string
  /** Accessible name or placeholder, for elements that show no text. */
  label: string
  /** In document coordinates, so it survives scrolling. */
  box: Box
  /** Pin position inside the element, as fractions of its size. */
  anchor: Point
}

export interface PageComment {
  id: string
  createdAt: number
  note: string
  url: string
  title: string
  viewport: { width: number, height: number }
  target: Target
  shotId?: string
  attachmentIds: string[]
}

/** An attached picture; it has an id once it is stored. */
export interface Attachment {
  id?: string
  dataUrl: string
}

export interface NewComment extends Pick<PageComment, 'note' | 'url' | 'title' | 'viewport' | 'target'> {
  shot?: string
  attachments: Attachment[]
}

export interface CommentEdit {
  id: string
  note: string
  attachments: Attachment[]
}
