/*
 * Datos inventados de demostración (Issue #102): los mismos de supabase/seed.sql, sin su
 * contraseña local ni sus ids fijos. Los usa scripts/load-demo-data.mjs.
 * El seed sigue siendo SQL (supabase db reset no ejecuta JS): si cambian los datos del seed,
 * actualiza también este módulo. Los números (técnico, cliente, servicio, orden, presupuesto)
 * son los mismos que en el seed para poder compararlos.
 */

/* n, nombre, teléfono, especialidad, turno, días libres (1 = lunes … 7 = domingo). */
export const technicians = [
  [1, "Tomás Técnico", "600000001", "Climatización", "morning", [6, 7]],
  [2, "Teresa Técnica", "600000002", "Electricidad", "morning", [6, 7]],
  [3, "Javier Moreno Díaz", "600000003", "Fontanería", "morning", [6, 7]],
  [4, "Lucía Romero Vega", "600000004", "Ascensores", "morning", [6, 7]],
  [5, "Manuel Jiménez Ortega", "600000005", "Calefacción", "morning", [6, 7]],
  [6, "Carmen Navarro Ruiz", "600000006", "Telecomunicaciones", "morning", [6, 7]],
  [7, "Rocío Delgado Prieto", "600000007", "Climatización", "afternoon", [1, 2]],
  [8, "Antonio Gil Serrano", "600000008", "Electricidad", "afternoon", [3, 4]],
  [9, "Pilar Castro Molina", "600000009", "Fontanería", "afternoon", [5, 6]],
  [10, "Francisco Ramos León", "600000010", "Mantenimiento general", "afternoon", [7, 1]],
  [11, "Elena Ortiz Campos", "600000011", "Calefacción", "morning", [1, 2]],
  [12, "David Márquez Rubio", "600000012", "Telecomunicaciones", "morning", [4, 5]],
].map(([n, fullName, phone, specialty, shift, rest]) => ({ n, fullName, phone, specialty, shift, rest }));

/* Excepciones: días desde el lunes de la semana actual. Primero las «off» (como el seed). */
export const shiftExceptions = [
  { tech: 11, dayOffset: 9, kind: "off", shift: null, reason: "Permiso" },
  { tech: 12, dayOffset: 14, kind: "off", shift: null, reason: "Vacaciones" },
  { tech: 12, dayOffset: 15, kind: "off", shift: null, reason: "Vacaciones" },
  { tech: 11, dayOffset: 7, kind: "extra", shift: "morning", reason: null },
];

/* n, nombre, CIF, contacto, email, teléfono, dirección. */
export const clients = [
  [1, "Talleres Guadalquivir S.L.", "B00000001", "Luis Ruiz", "luis@example.com", "954000001", "C/ Ejemplo 1, Sevilla"],
  [2, "Clínica Triana", "B00000002", "Marta Gil", "marta@example.com", "954000002", "C/ Ejemplo 2, Sevilla"],
  [3, "Hotel Macarena", "B00000003", "Pablo Sanz", "pablo@example.com", "954000003", "C/ Ejemplo 3, Sevilla"],
  [4, "Comunidad de Propietarios Edificio Los Remedios", "H41900135", "Rosario Márquez", "administracion.losremedios@example.com", "954000104", "Barrio de Los Remedios s/n, Sevilla"],
  [5, "Colegio Nuestra Señora del Rocío", "R4190027E", "Francisco Delgado", "secretaria@colegio-rocio.example.com", "954000105", "Av. de la Educación s/n, Bormujos"],
  [6, "Restaurante La Alameda S.L.", "B41900317", "Elena Castro", "elena@laalameda.example.com", "954000106", "Zona Alameda de Hércules s/n, Sevilla"],
  [7, "Hotel Puerta de Triana S.A.", "A41900457", "Sergio Herrera", "mantenimiento@hotelpuertatriana.example.com", "954000107", "Barrio de Triana s/n, Sevilla"],
  [8, "Clínica Dental Nervión S.L.", "B41900580", "Isabel Molina", "isabel@dentalnervion.example.com", "954000108", "Zona Nervión s/n, Sevilla"],
  [9, "Residencia de Mayores Aljarafe S.L.", "B41900622", "Antonio Gómez", "direccion@residencia-aljarafe.example.com", "954000109", "Urbanización El Aljarafe s/n, Mairena del Aljarafe"],
  [10, "Talleres Mecánicos Dos Hermanas S.L.", "B41900762", "José Manuel Rivas", "taller@tmdoshermanas.example.com", "954000110", "Polígono Industrial s/n, Dos Hermanas"],
  [11, "Panadería Hermanos Lora S.L.", "B41900804", "Dolores Lora", "pedidos@panaderialora.example.com", "954000111", "C/ Mayor s/n, Alcalá de Guadaíra"],
  [12, "Gimnasio Sevilla Este S.L.", "B41900945", "Raúl Fernández", "raul@gimnasiosevillaeste.example.com", "954000112", "Barrio de Sevilla Este s/n, Sevilla"],
  [13, "Comunidad de Propietarios Parque Alcosa", "H41901075", "Carmen Ortiz", "cp.alcosa@example.com", "954000113", "Barrio Parque Alcosa s/n, Sevilla"],
  [14, "Supermercados La Campana S.L.", "B41901117", "Miguel Ángel Prieto", "mantenimiento@lacampana-super.example.com", "954000114", "Av. de Andalucía s/n, La Rinconada"],
  [15, "Centro Médico Bormujos S.L.", "B41901257", "Laura Benítez", "laura@cmbormujos.example.com", "954000115", "Zona Centro s/n, Bormujos"],
  [16, "Hostal Santa Cruz S.L.", "B41901398", "Manuel Vargas", "reservas@hostalsantacruz.example.com", "954000116", "Barrio de Santa Cruz s/n, Sevilla"],
  [17, "Colegio Altair Mairena S.Coop.And.", "F41901422", "Pilar Rodríguez", "administracion@colegioaltair.example.com", "954000117", "Camino del Colegio s/n, Mairena del Alcor"],
  [18, "Bodegas El Aljarafe S.L.", "B41901562", "Juan Carlos Muñoz", "jcmunoz@bodegasaljarafe.example.com", "954000118", "Carretera Comarcal s/n, Umbrete"],
  [19, "Farmacia Ortiz C.B.", "E41901604", "Beatriz Ortiz", "farmacia.ortiz@example.com", "954000119", "Plaza del Ayuntamiento s/n, Camas"],
  [20, "Asociación Vecinal Pino Montano", "G41901745", "Rafael León", "av.pinomontano@example.com", "954000120", "Barrio Pino Montano s/n, Sevilla"],
  [21, "Oficinas Cartuja Business S.L.", "B41901885", "Cristina Serrano", "facility@cartujabusiness.example.com", "954000121", "Isla de la Cartuja s/n, Sevilla"],
  [22, "Mesón del Río S.L.", "B41901919", "Alberto Campos", "alberto@mesondelrio.example.com", "954000122", "Paseo del Río s/n, Coria del Río"],
  [23, "Hacienda Olivares Hotel Rural S.L.", "B41902057", "Inmaculada Reyes", "info@haciendaolivares.example.com", "954000123", "Camino Rural s/n, Olivares"],
  [24, "Lavandería Industrial Utrera S.L.", "B41902198", "David Sánchez", "produccion@lavanderiautrera.example.com", "954000124", "Polígono Industrial s/n, Utrera"],
  [25, "Escuela Infantil Los Girasoles S.L.", "B41902230", "Nuria Domínguez", "direccion@losgirasoles.example.com", "954000125", "C/ de las Flores s/n, Tomares"],
].map(([n, name, tax_id, contact_name, email, phone, address]) => ({ n, name, tax_id, contact_name, email, phone, address }));

/* n, nombre, descripción, precio (céntimos), activo. IVA 21 %. */
export const services = [
  [1, "Desplazamiento y diagnóstico", "Visita, diagnóstico y primera hora en Sevilla capital", 4500, true],
  [2, "Mano de obra oficial (hora)", null, 3800, true],
  [3, "Mano de obra ayudante (hora)", null, 2600, true],
  [4, "Mantenimiento preventivo de split", "Limpieza de filtros, batería y bandeja de condensados", 6500, true],
  [5, "Recarga de gas R32 (kg)", "Incluye prueba de estanqueidad", 5500, true],
  [6, "Desatasco con máquina", "Hasta 15 m de tubería", 12000, true],
  [7, "Sustitución de termo eléctrico 80 L", "Termo, montaje y retirada del antiguo", 42000, true],
  [8, "Revisión de cuadro eléctrico", "Reapriete, termografía y prueba de diferenciales", 9000, true],
  [9, "Punto de red Cat6 certificado", "Cableado, toma y certificación", 7500, true],
  [10, "Sustitución de luminaria LED", "Pantalla LED 60×60 incluida", 4800, true],
  [11, "Cambio de bombín de seguridad", "Bombín antibumping con 5 llaves", 8500, true],
  [12, "Visita de mantenimiento de ascensor", "Según contrato de mantenimiento", 15000, true],
  [13, "Recarga de gas R22 (kg)", "Gas descatalogado: ya no se ofrece", 9500, false],
].map(([n, name, description, unit_price_cents, is_active]) => ({ n, name, description, unit_price_cents, vat_rate: 21, is_active }));

/*
 * Órdenes 1–5 (las «originales» del seed): sus fechas se calculan aparte en el cargador.
 * Órdenes 6–62: off = día laborable relativo (null = sin fecha); rel = horas antes de ahora
 * para las que están en curso hoy; span = días laborables extra; tech = n.º de técnico.
 */
export const originalOrders = [
  { n: 1, client: 1, tech: null, title: "Revisión de caldera", description: "Revisión anual", priority: "medium", type: "hvac", status: "pending" },
  { n: 2, client: 2, tech: 1, title: "Avería de aire acondicionado", description: "No enfría en consulta 3", priority: "high", type: "hvac", status: "assigned" },
  { n: 3, client: 1, tech: 1, title: "Mantenimiento de climatización", description: "Limpieza de filtros y comprobación de presiones", priority: "low", type: "hvac", status: "in_progress" },
  { n: 4, client: 3, tech: 2, title: "Cuadro eléctrico saltando", description: "Planta 2", priority: "urgent", type: "electrical", status: "completed", notes: "Sustituido diferencial defectuoso." },
  { n: 5, client: 3, tech: null, title: "Instalación de enchufes", description: null, priority: "medium", type: "electrical", status: "cancelled" },
];

const P = null;
export const plannedOrders = [
  // Completadas
  [6, 7, 1, "Revisión de enfriadora en cubierta", "Ruido anómalo en compresor 2", "medium", "completed", -9, "09:00", 3, 0, P, "Ajustado soporte antivibratorio y revisadas presiones."],
  [7, 8, 2, "Sustitución de luminarias en gabinetes", "Parpadean varias pantallas en los gabinetes 2 y 3", "low", "completed", -9, "10:00", 2, 0, P, "Cambiadas 6 pantallas por LED."],
  [8, 4, 4, "Mantenimiento trimestral de ascensor", "Revisión de contrato: cabina, puertas y cuarto de máquinas", "medium", "completed", -8, "09:00", 2, 0, P, "Mantenimiento según contrato. Sin incidencias."],
  [9, 6, 3, "Fuga en desagüe de cámara frigorífica", "Charco bajo la cámara", "high", "completed", -8, "12:00", 2, 0, P, "Sustituida junta del desagüe."],
  [10, 9, 5, "Purgado de radiadores planta baja", "Radiadores fríos por la parte superior", "low", "completed", -7, "09:30", 2, 0, P, "Purgados 14 radiadores y ajustada presión."],
  [11, 10, 2, "Revisión de cuadro general", "Saltos puntuales del general por la tarde", "medium", "completed", -7, "08:00", 3, 0, P, "Reapretadas conexiones; termografía correcta."],
  [12, 11, 1, "Avería de cámara de conservación", "Temperatura a 12 °C", "urgent", "completed", -6, "07:30", 2, 0, P, "Sustituido ventilador del evaporador."],
  [13, 13, 3, "Bajante comunitaria obstruida", "Afecta a bajos B y C", "high", "completed", -6, "11:00", 3, 0, P, "Desatasco con máquina y limpieza de arqueta."],
  [14, 16, 1, "Limpieza de filtros de splits", "Splits de planta baja y primera. Avisar en recepción", "low", "completed", -5, "09:00", 4, 0, P, "Limpiados 18 equipos."],
  [15, 21, 6, "Ampliación de puntos de red", "8 puestos en planta 1", "medium", "completed", -5, "10:00", 4, 0, P, "Instalados y certificados 8 puntos Cat6."],
  [16, 15, 2, "Prueba de carga del grupo electrógeno", "Prueba en carga y revisión de nivel de gasoil", "medium", "completed", -4, "09:00", 2, 0, P, "Prueba correcta durante 45 minutos."],
  [17, 5, 1, "Recarga de gas en aulas", "Aulas 3 y 4 no enfrían", "medium", "completed", -3, "12:00", 3, 0, P, "Localizada microfuga, reparada y recargado R32."],
  [18, 14, 3, "Sustitución de termo eléctrico", "El termo pierde agua por la base", "medium", "completed", -2, "09:00", 2, 0, P, "Instalado termo de 80 L."],
  [19, 12, 2, "Iluminación de emergencia sin batería", "Cinco luminarias no se encienden al cortar la luz", "high", "completed", -2, "12:00", 2, 0, P, "Sustituidas 5 baterías de emergencia."],
  [20, 23, 1, "Instalación de bomba de calor", "Obra de varios días en zona de huéspedes", "medium", "completed", -4, "08:00", 10, 2, P, "Instalación terminada y puesta en marcha."],
  [21, 19, 4, "Puerta de ascensor no cierra", "Personas mayores sin acceso", "urgent", "completed", -1, "08:30", 2, 0, P, "Ajustado operador de puerta y cambiada fotocélula."],
  [22, 22, 3, "Sifón de fregadero industrial", "Pierde agua bajo el fregadero de cocina", "low", "completed", -1, "13:00", 1, 0, P, "Cambiado sifón."],
  // En curso
  [23, 25, 1, "Climatizador de aulas no arranca", "No arranca desde el cuadro. Aulas 1 a 4 sin climatización", "high", "in_progress", P, P, 3, 0, 2, P],
  [24, 18, 2, "Cableado de nave de embotellado", "Obra de varios días", "medium", "in_progress", 0, "08:00", 10, 2, P, P],
  [25, 20, 6, "Antena colectiva sin señal", "Sin señal en todo el edificio desde ayer", "medium", "in_progress", P, P, 2, 0, 1, P],
  [26, 24, 5, "Caldera industrial con presión baja", "Producción parada", "urgent", "in_progress", P, P, 4, 0, 3, P],
  // Asignadas (hoy, próximas y dos vencidas sin iniciar)
  [27, 2, 1, "Revisión de climatización de quirófano", "Comprobar caudal y filtros antes de la jornada de quirófano", "high", "assigned", 0, "13:00", 2, 0, P, P],
  [28, 7, 2, "Revisión de alumbrado del parking", "Seis luminarias apagadas en la planta -1", "medium", "assigned", 1, "09:00", 3, 0, P, P],
  [29, 9, 1, "Mantenimiento de fan-coils", "Limpieza de filtros y bandejas en la primera planta", "medium", "assigned", 1, "12:00", 3, 0, P, P],
  [30, 13, 4, "Inspección periódica de ascensor", "Inspección programada. Pedir las llaves del cuarto de máquinas en conserjería", "medium", "assigned", 1, "10:00", 2, 0, P, P],
  [31, 6, 3, "Revisión de grifería en cocina", "Dos grifos gotean en la zona de lavado", "low", "assigned", 2, "09:00", 2, 0, P, P],
  [32, 17, 1, "Revisión de climatización del comedor", "El comedor no baja de 27 °C a mediodía", "medium", "assigned", 2, "11:00", 2, 0, P, P],
  [33, 3, 2, "Cuadro de habitaciones planta 4", "Sin luz en 6 habitaciones", "urgent", "assigned", 0, "09:00", 2, 0, P, P],
  [34, 8, 1, "Split de recepción gotea", "Cae agua sobre el mostrador de recepción", "high", "assigned", 2, "13:00", 2, 0, P, P],
  [35, 10, 3, "Instalación de lavamanos en taller", "Dos lavamanos nuevos junto a los vestuarios", "low", "assigned", 3, "09:00", 3, 0, P, P],
  [36, 11, 2, "Toma de corriente del horno", "Salta el diferencial al encender", "high", "assigned", 3, "08:00", 2, 0, P, P],
  [37, 15, 1, "Mantenimiento preventivo de VRV", "Revisión semestral de unidades exteriores e interiores", "medium", "assigned", 3, "10:00", 4, 0, P, P],
  [38, 21, 6, "Configuración de centralita IP", "Alta de cuatro extensiones y desvío fuera de horario", "low", "assigned", 4, "10:00", 3, 0, P, P],
  [39, 4, 1, "Extractores de garaje ruidosos", "Ruido en los extractores de la planta -2 por la noche", "medium", "assigned", 4, "09:00", 2, 0, P, P],
  [40, 12, 3, "Fuga en vestuarios", "Charco en las duchas del vestuario masculino", "high", "assigned", 4, "12:00", 2, 0, P, P],
  [41, 16, 2, "Revisión de instalación eléctrica (OCA)", "Comprobaciones previas a la inspección de la OCA", "medium", "assigned", 5, "09:00", 4, 0, P, P],
  [42, 5, 1, "Renovación de climatización de biblioteca", "Obra de varios días", "medium", "assigned", 6, "08:00", 10, 2, P, P],
  [43, 14, 4, "Mantenimiento de ascensor de carga", "Revisión de guías, frenos y botonera. Dejarlo fuera de servicio", "low", "assigned", 7, "09:00", 3, 0, P, P],
  [44, 19, 3, "Revisión de acometida de agua", "Baja presión en la entrada general", "low", "assigned", 8, "11:00", 2, 0, P, P],
  [45, 22, 2, "Conexión eléctrica de campana extractora", "Campana nueva ya montada; falta la conexión al cuadro", "medium", "assigned", 9, "09:00", 2, 0, P, P],
  [46, 23, 1, "Revisión de bomba de calor", "Comprobar presiones y consumo tras la puesta en marcha", "low", "assigned", 12, "10:00", 2, 0, P, P],
  [47, 9, 5, "Revisión anual de calderas", "Dos días: edificio A y B", "medium", "assigned", 10, "08:00", 10, 1, P, P],
  [48, 1, 3, "Fuga en circuito de lavado de vehículos", "Pierde agua en la bomba de recirculación. Lavado parado", "urgent", "assigned", -1, "13:00", 2, 0, P, P],
  [49, 25, 2, "Luces del patio intermitentes", "Se apagan solas al cabo de unos minutos", "low", "assigned", -2, "10:00", 1, 0, P, P],
  [50, 18, 3, "Válvula de llenado del depósito de agua", "La válvula no cierra y el depósito rebosa", "medium", "assigned", 15, "09:00", 2, 0, P, P],
  // Pendientes (sin técnico)
  [51, 20, P, "Revisión de porteros automáticos", "Tres viviendas no oyen la llamada del portal", "medium", "pending", 1, "10:00", 2, 0, P, P],
  [52, 24, P, "Calefacción de oficinas no enciende", "Oficinas sin calefacción desde primera hora", "urgent", "pending", 0, "12:00", 2, 0, P, P],
  [53, 2, P, "Toma eléctrica para equipo de rayos", "Línea independiente para el equipo nuevo de rayos", "high", "pending", 3, "09:00", 3, 0, P, P],
  [54, 6, P, "Revisión de terraza climatizada", "Antes de la temporada", "low", "pending", P, P, P, 0, P, P],
  [55, 13, P, "Portero automático sin audio", "Se abre la puerta, pero no se oye a quien llama", "medium", "pending", 5, "11:00", 1, 0, P, P],
  [56, 17, P, "Cambio de radiadores en aulas", "Cuatro radiadores con fugas en las aulas 5 y 6", "low", "pending", 14, "09:00", 4, 0, P, P],
  // Canceladas
  [57, 11, P, "Revisión de horno de convección", "El cliente lo resuelve con el fabricante", "low", "cancelled", 2, "09:00", 2, 0, P, P],
  [58, 7, 4, "Revisión de montacargas", "Aplazada por el cliente", "medium", "cancelled", 3, "12:00", 2, 0, P, P],
  [59, 21, P, "Cableado de sala de reuniones", P, "low", "cancelled", P, P, P, 0, P, P],
  [60, 10, 5, "Purgado de circuito de calefacción", P, "low", "cancelled", -3, "09:00", 2, 0, P, P],
  // Fin de semana (RN-10): sábado anterior (61) y siguiente (62), turno de tarde de su técnico.
  [61, 22, 8, "Avería de cámara frigorífica en sábado", "Servicio de urgencia en fin de semana", "urgent", "completed", P, "16:00", 3, 0, P, "Sustituido presostato y recuperada la temperatura."],
  [62, 3, 7, "Revisión de climatización del salón de eventos", "Antes de un evento del domingo", "high", "assigned", P, "16:00", 2, 0, P, P],
].map(([n, client, tech, title, description, priority, status, off, hh, dur, span, rel, notes]) => ({
  n, client, tech, title, description, priority, status, off, hh, dur, span, rel, notes,
}));

/* Sábado relativo al lunes de la semana actual (órdenes 61 y 62). */
export const weekendOffsets = { 61: -2, 62: 12 };

const TYPES = {
  hvac: [6, 10, 12, 14, 17, 20, 23, 26, 27, 29, 32, 34, 37, 42, 46, 47, 52, 54, 56, 60, 61, 62],
  electrical: [7, 11, 16, 19, 24, 28, 33, 36, 41, 45, 49, 53],
  plumbing: [9, 13, 18, 22, 31, 35, 40, 44, 48, 50],
  telecom: [15, 25, 38, 51, 55, 59],
  maintenance: [8, 21, 30, 39, 43, 58],
};
export function orderType(n) {
  for (const [type, ns] of Object.entries(TYPES)) if (ns.includes(n)) return type;
  return "other";
}

/* Líneas de las órdenes: [orden, servicio, cantidad, posición]. */
export const orderLines = [
  [4, 1, 1, 1], [4, 8, 1, 2], [4, 2, 1.5, 3],
  [6, 1, 1, 1], [6, 2, 3, 2],
  [7, 10, 6, 1], [7, 2, 2, 2],
  [8, 12, 1, 1],
  [9, 1, 1, 1], [9, 2, 2, 2],
  [10, 2, 2, 1], [10, 3, 2, 2],
  [11, 8, 1, 1], [11, 2, 3, 2],
  [12, 1, 1, 1], [12, 2, 2, 2], [12, 3, 2, 3],
  [13, 6, 1, 1], [13, 2, 3, 2],
  [14, 4, 18, 1],
  [15, 9, 8, 1],
  [16, 1, 1, 1], [16, 2, 2, 2],
  [17, 1, 1, 1], [17, 5, 2.5, 2], [17, 2, 3, 3],
  [18, 7, 1, 1], [18, 2, 2, 2],
  [19, 1, 1, 1], [19, 2, 2, 2],
  [20, 1, 1, 1], [20, 2, 30, 2], [20, 3, 30, 3],
  [21, 12, 1, 1], [21, 2, 2, 2],
  [22, 1, 1, 1], [22, 2, 1, 2],
  [23, 1, 1, 1], [23, 2, 3, 2],
  [27, 2, 2, 1],
  [28, 2, 3, 1], [28, 10, 4, 2],
  [33, 8, 1, 1], [33, 2, 2, 2],
  [42, 1, 1, 1], [42, 2, 24, 2], [42, 3, 24, 3], [42, 4, 6, 4],
  [47, 1, 1, 1], [47, 2, 8, 2],
  [51, 1, 1, 1],
  [53, 2, 3, 1],
  [61, 1, 1, 1], [61, 2, 2, 2],
  [62, 4, 3, 1], [62, 2, 1, 2],
].map(([order, service, quantity, position]) => ({ order, service, quantity, position }));

/* Presupuestos: age = días antes de hoy; los aceptados toman la fecha de su orden (orderN). */
export const quotes = [
  [1, 23, "accepted", P, 20, false, "Instalación de bomba de calor en zona de huéspedes"],
  [2, 21, "accepted", P, 15, false, "Ampliación de 8 puestos de red"],
  [3, 12, "rejected", 40, P, false, "Sustitución de luminarias de la sala de máquinas"],
  [4, 5, "accepted", P, 42, false, "Renovación de climatización de la biblioteca"],
  [5, 9, "accepted", P, 47, false, "Revisión anual de calderas, edificios A y B"],
  [6, 3, "rejected", 25, P, false, "Cambio de bombines en habitaciones"],
  [7, 14, "sent", 18, P, false, P],
  [8, 8, "rejected", 15, P, true, "El cliente lo resolverá con su mantenedor"],
  [9, 2, "sent", 10, P, false, "Mantenimiento de splits de consultas"],
  [10, 16, "sent", 6, P, false, P],
  [11, 24, "sent", 3, P, false, "Revisión de cuadros de la nave"],
  [12, 11, "draft", 4, P, false, P],
  [13, 7, "draft", 2, P, false, "Pendiente de confirmar número de luminarias"],
  [14, 19, "draft", 1, P, false, P],
  [15, 25, "draft", 0, P, false, "Borrador sin líneas"],
].map(([n, client, status, age, orderN, fromDraft, notes]) => ({ n, client, status, age, orderN, fromDraft, notes }));

/* Líneas de los presupuestos no aceptados (los aceptados copian las de su orden). */
export const quoteLines = [
  [3, 10, 12, 1], [3, 2, 4, 2],
  [6, 11, 20, 1], [6, 2, 6, 2],
  [7, 7, 1, 1], [7, 2, 2, 2],
  [8, 6, 1, 1],
  [9, 4, 6, 1], [9, 1, 1, 2],
  [10, 8, 2, 1], [10, 2, 4, 2],
  [11, 8, 3, 1], [11, 2, 6, 2], [11, 3, 6, 3],
  [12, 1, 1, 1], [12, 5, 1.5, 2],
  [13, 10, 10, 1],
  [14, 6, 1, 1], [14, 2, 2, 2],
].map(([quote, service, quantity, position]) => ({ quote, service, quantity, position }));
