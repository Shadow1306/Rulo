const express = require('express');
const cors = require('cors');
const path = require('path');
const mqtt = require('mqtt');
const WebSocket = require('ws');
const { createClient } = require('@supabase/supabase-js');

// ================= CONFIGURACIÓN =================
const app = express();
const PORT = process.env.PORT || 3000;

// ================= SUPABASE CONFIGURATION =================
// Obtener variables de entorno (Railway las configura automáticamente)
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;

// Crear cliente de Supabase
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// ================= MQTT CLIENT =================
const mqttOptions = {
  username: 'Martin',
  password: 'cafecafe08',
  clientId: 'backend_' + Math.random().toString(16).substring(2),
  clean: true,
  keepalive: 60,
  reconnectPeriod: 3000,
  connectTimeout: 30000
};

const mqttClient = mqtt.connect(
  'wss://a5cb399e4d6745dcae5e345ce42a5791.s1.eu.hivemq.cloud:8884/mqtt',
  mqttOptions
);

// ================= WEB SOCKET (para tiempo real) =================
const wss = new WebSocket.Server({ port: 8080 });

wss.on('connection', async (ws) => {
  console.log('🔌 Cliente WebSocket conectado');
  
  try {
    // Obtener últimos 50 mensajes desde Supabase
    const { data, error } = await supabase
      .from('mensajes')
      .select('*')
      .order('timestamp', { ascending: false })
      .limit(50);
    
    if (error) throw error;
    
    // Enviar historial al cliente
    ws.send(JSON.stringify({
      type: 'historial',
      data: data.reverse() // Revertir para mostrar más antiguos primero
    }));
    
    console.log(`📜 Historial enviado: ${data.length} mensajes`);
  } catch (err) {
    console.error('❌ Error al cargar historial:', err);
    ws.send(JSON.stringify({
      type: 'error',
      mensaje: 'Error al cargar el historial'
    }));
  }
});

// ================= FUNCIONES MQTT =================
mqttClient.on('connect', () => {
  console.log('✅ Conectado al broker MQTT');
  
  // Suscribirse a los tópicos del ESP8266
  const topics = [
    'SEMAFORO/ESTADO',
    'SEMAFORO/CAMPO',
    'SEMAFORO/LUZ'
  ];
  
  topics.forEach(topic => {
    mqttClient.subscribe(topic, { qos: 1 });
    console.log(`📡 Suscrito a: ${topic}`);
  });
});

mqttClient.on('message', async (topic, message) => {
  const dato = message.toString();
  console.log(`📨 [${topic}] → ${dato}`);
  
  // 🔄 CAMBIO: Guardar en Supabase en lugar de SQLite
  try {
    const { data, error } = await supabase
      .from('mensajes')
      .insert([
        { 
          topic: topic, 
          mensaje: dato,
          timestamp: new Date().toISOString()
        }
      ]);
    
    if (error) {
      console.error('❌ Error al guardar en Supabase:', error);
    } else {
      console.log('💾 Mensaje guardado en Supabase');
    }
  } catch (err) {
    console.error('❌ Error al guardar en Supabase:', err);
  }
  
  // Enviar a clientes WebSocket
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(JSON.stringify({
        type: 'nuevo_mensaje',
        topic: topic,
        mensaje: dato,
        timestamp: new Date().toISOString()
      }));
    }
  });
});

mqttClient.on('error', (err) => {
  console.error('❌ Error MQTT:', err);
});

mqttClient.on('offline', () => {
  console.log('⚠️ MQTT offline');
});

mqttClient.on('reconnect', () => {
  console.log('🔄 Reconnectando MQTT...');
});

// ================= MIDDLEWARE =================
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// ================= API REST (ACTUALIZADA) =================

// Obtener historial completo
app.get('/api/historial', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 100;
    
    const { data, error } = await supabase
      .from('mensajes')
      .select('*')
      .order('timestamp', { ascending: false })
      .limit(limit);
    
    if (error) throw error;
    
    res.json(data.reverse());
  } catch (err) {
    console.error('Error en /api/historial:', err);
    res.status(500).json({ error: err.message });
  }
});

// Obtener mensajes por tópico
app.get('/api/historial/:topic', async (req, res) => {
  try {
    const { topic } = req.params;
    const limit = parseInt(req.query.limit) || 50;
    
    const { data, error } = await supabase
      .from('mensajes')
      .select('*')
      .eq('topic', topic)
      .order('timestamp', { ascending: false })
      .limit(limit);
    
    if (error) throw error;
    
    res.json(data.reverse());
  } catch (err) {
    console.error('Error en /api/historial/:topic:', err);
    res.status(500).json({ error: err.message });
  }
});

// Obtener estadísticas
app.get('/api/estadisticas', async (req, res) => {
  try {
    // Obtener todos los mensajes para calcular estadísticas
    const { data, error } = await supabase
      .from('mensajes')
      .select('*')
      .order('timestamp', { ascending: false });
    
    if (error) throw error;
    
    // Calcular estadísticas
    const total = data.length;
    const topics = new Set(data.map(d => d.topic));
    const ultimoMensaje = data.length > 0 ? data[0].timestamp : null;
    
    // Contar mensajes por tópico
    const porTopic = {};
    data.forEach(d => {
      porTopic[d.topic] = (porTopic[d.topic] || 0) + 1;
    });
    
    res.json({
      total,
      topics: topics.size,
      ultimo_mensaje: ultimoMensaje,
      por_topic: porTopic
    });
  } catch (err) {
    console.error('Error en /api/estadisticas:', err);
    res.status(500).json({ error: err.message });
  }
});

// Limpiar historial (con confirmación)
app.delete('/api/historial', async (req, res) => {
  try {
    // Eliminar todos los registros de la tabla
    const { error } = await supabase
      .from('mensajes')
      .delete()
      .neq('id', 0); // Elimina todos los registros
    
    if (error) throw error;
    
    res.json({ 
      message: 'Historial limpiado exitosamente',
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error('Error en DELETE /api/historial:', err);
    res.status(500).json({ error: err.message });
  }
});

// 🔥 NUEVO: Obtener último estado del semáforo
app.get('/api/ultimo-estado', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('mensajes')
      .select('*')
      .eq('topic', 'SEMAFORO/ESTADO')
      .order('timestamp', { ascending: false })
      .limit(1);
    
    if (error) throw error;
    
    res.json(data.length > 0 ? data[0] : null);
  } catch (err) {
    console.error('Error en /api/ultimo-estado:', err);
    res.status(500).json({ error: err.message });
  }
});

// ================= HEALTH CHECK =================
app.get('/health', (req, res) => {
  res.json({
    status: 'OK',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// ================= INICIAR SERVIDOR =================
app.listen(PORT, () => {
  console.log(`\n🚀 Servidor corriendo en http://localhost:${PORT}`);
  console.log(`📡 WebSocket en ws://localhost:8080`);
  console.log(`🗄️  Base de datos: Supabase (${SUPABASE_URL})\n`);
});

// ================= MANEJO DE CIERRE =================
process.on('SIGINT', () => {
  console.log('\n🔴 Cerrando conexiones...');
  mqttClient.end();
  process.exit();
});

process.on('SIGTERM', () => {
  console.log('\n🔴 Terminando proceso...');
  mqttClient.end();
  process.exit();
});