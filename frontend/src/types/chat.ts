export interface Turn {
  role: 'user' | 'assistant'
  text: string
}

export interface ChatMessage extends Turn {
  id: string
  createdAt: string
  profileName?: string
}
