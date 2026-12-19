import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api';

interface Conversation {
  pet_id: string;
  pet_name: string;
  owner_name: string;
  last_message: string;
}

export default function Conversations() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    api.getConversations()
      .then(setConversations)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p>Loading...</p>;

  return (
    <div>
      <h2 style={{ marginBottom: 20 }}>Messages</h2>
      {conversations.length === 0 ? (
        <div className="card">
          <p>No conversations yet.</p>
        </div>
      ) : (
        <div>
          {conversations.map((conv) => (
            <div
              key={conv.pet_id}
              className="card clickable-row"
              onClick={() => navigate(`/chat/${conv.pet_id}`)}
              style={{ cursor: 'pointer' }}
            >
              <div style={{ fontWeight: 600 }}>{conv.pet_name}</div>
              <div style={{ color: '#6b7280', fontSize: 14 }}>Owner: {conv.owner_name || 'Unknown'}</div>
              {conv.last_message && (
                <div style={{ marginTop: 8, color: '#9ca3af', fontSize: 14 }}>
                  {conv.last_message.length > 50 ? conv.last_message.slice(0, 50) + '...' : conv.last_message}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
