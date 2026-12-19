import { useState, useEffect, useRef, FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../../api';

interface Message {
  id: string;
  content: string;
  sender_name: string;
  sender_role: string;
  created_at: string;
  image_url?: string;
}

export default function Chat() {
  const { petId } = useParams<{ petId: string }>();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadMessages = async () => {
    if (!petId) return;
    const data = await api.getMessages(petId);
    setMessages(data);
    setLoading(false);
  };

  useEffect(() => {
    loadMessages();
    const interval = setInterval(loadMessages, 10000);
    return () => clearInterval(interval);
  }, [petId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!petId || !newMessage.trim()) return;

    setSending(true);
    try {
      await api.sendMessage(petId, newMessage.trim());
      setNewMessage('');
      await loadMessages();
    } finally {
      setSending(false);
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !petId) return;

    setSending(true);
    try {
      await api.sendMessageWithImage(petId, file);
      await loadMessages();
    } finally {
      setSending(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  if (loading) return <p>Loading...</p>;

  return (
    <div style={{ height: 'calc(100vh - 140px)', display: 'flex', flexDirection: 'column' }}>
      <div style={{ marginBottom: 16 }}>
        <button className="btn btn-secondary" onClick={() => navigate('/conversations')}>
          Back to Messages
        </button>
      </div>

      <div
        className="card"
        style={{
          flex: 1,
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          padding: 16,
        }}
      >
        {messages.length === 0 ? (
          <p style={{ color: '#9ca3af' }}>No messages yet. Start the conversation!</p>
        ) : (
          messages.map((msg) => {
            const isVet = msg.sender_role === 'vet';
            return (
              <div
                key={msg.id}
                style={{
                  alignSelf: isVet ? 'flex-end' : 'flex-start',
                  maxWidth: '70%',
                  marginBottom: 12,
                }}
              >
                <div
                  style={{
                    background: isVet ? '#0d9488' : '#e5e7eb',
                    color: isVet ? 'white' : '#333',
                    padding: '10px 14px',
                    borderRadius: 12,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>
                    {msg.sender_name || (isVet ? 'You' : 'Owner')}
                  </div>
                  {msg.image_url && (
                    <div style={{ marginBottom: 8 }}>
                      <span style={{ fontSize: 24 }}>📷</span>
                      <span style={{ marginLeft: 8, fontSize: 12 }}>Image attached</span>
                    </div>
                  )}
                  {msg.content && <div>{msg.content}</div>}
                  <div style={{ fontSize: 10, marginTop: 4, opacity: 0.7 }}>
                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSend} style={{ display: 'flex', gap: 8, marginTop: 16 }}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending}
          style={{ padding: '10px 12px' }}
        >
          📷
        </button>
        <input
          type="text"
          className="input"
          value={newMessage}
          onChange={(e) => setNewMessage(e.target.value)}
          placeholder="Type a message..."
          disabled={sending}
        />
        <button type="submit" className="btn btn-primary" disabled={sending || !newMessage.trim()}>
          {sending ? 'Sending...' : 'Send'}
        </button>
      </form>
    </div>
  );
}
