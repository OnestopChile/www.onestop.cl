// Cómo se entregan las cosas de un trato aceptado. El envío lo contrata cada persona en la empresa elegida
// y registra aquí el seguimiento. Crear envíos automáticamente requiere un contrato comercial con cada empresa.
export const METHODS = {
  persona: { name: 'En persona', courier: false, help: 'Júntense en un lugar público y prueben todo antes de despedirse.', url: '' },
  chilexpress: { name: 'Chilexpress', courier: true, help: 'Lleva el paquete a una sucursal y anota el número de orden de transporte.', url: 'https://www.chilexpress.cl/' },
  starken: { name: 'Starken', courier: true, help: 'Lleva el paquete a una sucursal y anota el número de orden de flete.', url: 'https://www.starken.cl/' },
  bluexpress: { name: 'Blue Express', courier: true, help: 'Entrega el paquete en un punto Blue Express y anota el número de seguimiento.', url: 'https://www.blue.cl/' },
  correos: { name: 'Correos de Chile', courier: true, help: 'Despacha en una sucursal y anota el número de envío.', url: 'https://www.correos.cl/' },
  uber: { name: 'Uber (envío en el día)', courier: true, help: 'Pide el envío en la app de Uber y pega el enlace para seguirlo.', url: 'https://www.uber.com/cl/es/' },
} as const
export type Method = keyof typeof METHODS
