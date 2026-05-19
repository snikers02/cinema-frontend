import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { useAuthStore } from './store/useAuthStore';

// 1. ІМПОРТУЄМО НАШ НОВИЙ КРАСИВИЙ КОМПОНЕНТ ЛОГІНУ!
import Login from './pages/Login';
import Register from './pages/Register';
import Home from './pages/Home';
import RoomView from './pages/RoomView';
import Profile from './pages/Profile';

function RoomViewRoute() {
  const { roomId } = useParams();
  return <RoomView key={roomId} />;
}

function App() {
  // Перевіряємо, чи залогінений юзер
  const isAuth = useAuthStore((state) => state.isAuth);

  return (
    <div className="min-h-screen bg-gray-900">
      <Routes>
        {/* Головна — публічний лендинг (а дії всередині можуть вимагати логін) */}
        <Route path="/" element={<Home />} />
        <Route
          path="/room/:roomId"
          element={isAuth ? <RoomViewRoute /> : <Navigate to="/login" replace />}
        />
        <Route
          path="/profile"
          element={isAuth ? <Profile /> : <Navigate to="/login" replace />}
        />
        
        {/* Сторінка нашого нового логіну */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
      </Routes>
    </div>
  );
}

export default App;