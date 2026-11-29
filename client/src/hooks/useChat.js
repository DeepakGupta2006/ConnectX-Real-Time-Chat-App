// Owner: Member 4 (Real-Time Developer)
import { useContext } from 'react';
import { ChatContext } from '../context/ChatContext';

// Everything the UI needs for chatting. See context/ChatContext.jsx for the full list.
export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>');
  return ctx;
}
