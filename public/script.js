// ====================================================
// PANEL DE CONTROL - VERSIÓN CON WEBSOCKET + API REST
// ====================================================

// ================= CONFIGURACIÓN WEBSOCKET =================
// Detecta si estamos en HTTPS para usar WSS o WS
const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);

// ================= REFERENCIAS A ELEMENTOS HTML =================
const estado = document.getElementById("estado");
const lblLuz = document.getElementById("lblLuz");
const lblCampo = document.getElementById("lblCampo");
const lblSemaforo = document.getElementById("lblSemaforo");
const lblBuzzer = document.getElementById("lblBuzzer");
const historial = document.getElementById("historial");
const totalMsgs = document.getElementById("totalMsgs");
const ultimoMsg = document.getElementById("ultimoMsg");
const btnLimpiar = document.getElementById("btnLimpiar");

// ================= VARIABLES GLOBALES =================
let historialCompleto = [];
let ultimoEstado = {};

// ================= FUNCIONES DE INTERFAZ =================

// Mostrar historial en el panel
function mostrarHistorial(mensajes) {
    const contenedor = document.getElementById('historial');
    const ultimos = mensajes.slice(-50); // Mostrar últimos 50
    
    if (ultimos.length === 0) {
        contenedor.innerHTML = '<p style="color: #999; text-align: center;">📭 No hay mensajes en el historial</p>';
        return;
    }
    
    contenedor.innerHTML = ultimos.reverse().map(msg => {
        const hora = new Date(msg.timestamp).toLocaleTimeString();
        const topic = msg.topic || 'DESCONOCIDO';
        const mensaje = msg.mensaje || msg.dato || 'Sin datos';
        return `<p><b>${hora}</b> | ${topic} → ${mensaje}</p>`;
    }).join('');
}

// Actualizar estadísticas
function actualizarEstadisticas(mensajes) {
    if (totalMsgs) {
        totalMsgs.textContent = mensajes.length;
    }
    
    if (ultimoMsg && mensajes.length > 0) {
        const ultimo = mensajes[mensajes.length - 1];
        ultimoMsg.textContent = `${ultimo.topic || 'N/A'} → ${ultimo.mensaje || ultimo.dato || 'N/A'}`;
    }
}

// Actualizar panel de estado en tiempo real
function actualizarPanel(data) {
    const { topic, mensaje } = data;
    
    switch(topic) {
        case 'SEMAFORO/LUZ':
            lblLuz.innerHTML = mensaje === 'LUZ' ? '☀️ Hay luz' : '🌙 Oscuridad';
            break;
        case 'SEMAFORO/CAMPO':
            lblCampo.innerHTML = mensaje === 'DETECTADO' ? '🧲 Detectado' : 'Sin detectar';
            break;
        case 'SEMAFORO/ESTADO':
            const emojis = { 'ROJO': '🔴', 'AMARILLO': '🟡', 'VERDE': '🟢' };
            lblSemaforo.innerHTML = `${emojis[mensaje] || '⭕'} ${mensaje}`;
            break;
    }
}

// ================= CONEXIÓN WEBSOCKET =================

// Evento: conexión exitosa
ws.onopen = () => {
    estado.innerHTML = '🟢 Conectado';
    estado.className = 'conectado';
    console.log('✅ WebSocket conectado al servidor');
};

// Evento: cierre de conexión
ws.onclose = () => {
    estado.innerHTML = '🔴 Desconectado';
    estado.className = 'desconectado';
    console.log('❌ WebSocket desconectado');
    
    // Intentar reconectar después de 5 segundos
    setTimeout(() => {
        console.log('🔄 Intentando reconectar WebSocket...');
        window.location.reload();
    }, 5000);
};

// Evento: error en WebSocket
ws.onerror = (error) => {
    console.error('❌ Error WebSocket:', error);
    estado.innerHTML = '⚠️ Error de conexión';
    estado.className = 'desconectado';
};

// Evento: recepción de mensaje
ws.onmessage = (event) => {
    try {
        const data = JSON.parse(event.data);
        console.log('📨 Mensaje recibido:', data);
        
        switch(data.type) {
            case 'historial':
                // Cargar historial completo
                historialCompleto = data.data || [];
                mostrarHistorial(historialCompleto);
                actualizarEstadisticas(historialCompleto);
                console.log(`📜 Historial cargado: ${historialCompleto.length} mensajes`);
                break;
                
            case 'nuevo_mensaje':
                // Agregar nuevo mensaje al historial
                historialCompleto.push(data);
                mostrarHistorial(historialCompleto);
                actualizarEstadisticas(historialCompleto);
                actualizarPanel(data);
                console.log(`💾 Nuevo mensaje: ${data.topic} → ${data.mensaje}`);
                break;
                
            case 'error':
                console.error('❌ Error del servidor:', data.mensaje);
                break;
                
            default:
                console.log('📦 Tipo de mensaje desconocido:', data.type);
        }
    } catch (err) {
        console.error('❌ Error al procesar mensaje:', err);
    }
};

// ================= FUNCIONES DE LA API REST =================

// Limpiar historial
async function limpiarHistorial() {
    if (!confirm('⚠️ ¿Estás seguro de eliminar TODO el historial?')) {
        return;
    }
    
    try {
        const response = await fetch('/api/historial', { 
            method: 'DELETE' 
        });
        
        if (response.ok) {
            historialCompleto = [];
            mostrarHistorial([]);
            actualizarEstadisticas([]);
            alert('✅ Historial limpiado exitosamente');
        } else {
            const error = await response.json();
            alert(`❌ Error: ${error.error || 'No se pudo limpiar el historial'}`);
        }
    } catch (error) {
        console.error('❌ Error en limpiarHistorial:', error);
        alert('❌ Error al conectar con el servidor');
    }
}

// Cargar historial inicial desde la API
async function cargarHistorialInicial() {
    try {
        const response = await fetch('/api/historial?limit=100');
        
        if (response.ok) {
            const data = await response.json();
            if (data && data.length > 0) {
                historialCompleto = data;
                mostrarHistorial(historialCompleto);
                actualizarEstadisticas(historialCompleto);
                console.log(`📜 Historial inicial cargado: ${data.length} mensajes`);
            }
        } else {
            console.error('❌ Error al cargar historial inicial:', response.status);
        }
    } catch (error) {
        console.error('❌ Error al cargar historial inicial:', error);
    }
}

// ================= INICIALIZACIÓN =================
document.addEventListener('DOMContentLoaded', () => {
    console.log('🚀 Panel de control inicializado');
    
    // Asignar evento al botón limpiar
    if (btnLimpiar) {
        btnLimpiar.addEventListener('click', limpiarHistorial);
    }
    
    // Cargar historial desde la API
    cargarHistorialInicial();
});

// ====================================================
// FUNCIONES DE RESPALDO (para compatibilidad)
// ====================================================

// Función para agregar evento manualmente (si se necesita)
function agregarEvento(topic, dato) {
    let hora = new Date().toLocaleTimeString();
    historial.innerHTML = 
        "<p><b>" + hora + "</b> | " + topic + " → " + dato + "</p>" +
        historial.innerHTML;
}