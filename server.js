const express = require('express');
const cors = require('cors');
const path = require('path');
const mqtt = require('mqtt');
const sqlite3 = require('sqlite3').verbose();
const WebSocket = require('ws');

// ================= CONFIGURACIÓN =================
const app = express();
const PORT = process.env.PORT || 3000;

// ================= BASE DE DATOS =================
const db = new sqlite3.Database('./database/historial.db');

// Crear tabla si no existe
db.run(`
  CREATE TABLE IF NOT EXISTS mensajes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
    topic TEXT NOT NULL,
    mensaje TEXT NOT NULL,
    ip TEXT
  )
`);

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

wss.on('connection', (ws) => {
  console.log('Cliente WebSocket conectado');
  
  // Enviar último historial al conectarse
  db.all(
    'SELECT * FROM mensajes ORDER BY timestamp DESC LIMIT 50',
    (err, rows) => {
      if (!err && rows) {
        ws.send(JSON.stringify({
          type: 'historial',
          data: rows.reverse()
        }));
      }
    }
  );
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

mqttClient.on('message', (topic, message) => {
  const dato = message.toString();
  console.log(`📨 [${topic}] → ${dato}`);
  
  // Guardar en base de datos
  const stmt = db.prepare(
    'INSERT INTO mensajes (topic, mensaje) VALUES (?, ?)'
  );
  stmt.run(topic, dato);
  stmt.finalize();
  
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

// ================= API REST =================
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Obtener historial completo
app.get('/api/historial', (req, res) => {
  const limit = req.query.limit || 100;
  db.all(
    'SELECT * FROM mensajes ORDER BY timestamp DESC LIMIT ?',
    [limit],
    (err, rows) => {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.json(rows.reverse());
    }
  );
});

// Obtener mensajes por tópico
app.get('/api/historial/:topic', (req, res) => {
  const { topic } = req.params;
  const limit = req.query.limit || 50;
  
  db.all(
    'SELECT * FROM mensajes WHERE topic = ? ORDER BY timestamp DESC LIMIT ?',
    [topic, limit],
    (err, rows) => {
      if (err) {
        res.status(500).json({ error: err.message });
        return;
      }
      res.json(rows.reverse());
    }
  );
});

// Obtener estadísticas
app.get('/api/estadisticas', (req, res) => {
  db.get(`
    SELECT 
      COUNT(*) as total,
      COUNT(DISTINCT topic) as topics,
      MAX(timestamp) as ultimo_mensaje
    FROM mensajes
  `, (err, row) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json(row);
  });
});

// Limpiar historial (opcional, con autenticación)
app.delete('/api/historial', (req, res) => {
  db.run('DELETE FROM mensajes', (err) => {
    if (err) {
      res.status(500).json({ error: err.message });
      return;
    }
    res.json({ message: 'Historial limpiado' });
  });
});

// ================= INICIAR SERVIDOR =================
app.listen(PORT, () => {
  console.log(`🚀 Servidor corriendo en http://localhost:${PORT}`);
  console.log(`📡 WebSocket en ws://localhost:8080`);
});

// Cerrar conexiones al finalizar
process.on('SIGINT', () => {
  console.log('\n🔴 Cerrando conexiones...');
  mqttClient.end();
  db.close();
  process.exit();
});