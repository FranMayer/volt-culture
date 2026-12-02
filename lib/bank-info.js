// Datos bancarios para transferencias + WhatsApp de ventas. Los usan el checkout
// (CheckoutModal) y el mail de pedido por transferencia (lib/server/transfer-emails.js).
// PROVISORIO: número temporal, va a volver a cambiar. Cambiarlo acá alcanza para
// todo el sitio (footer, botón flotante, páginas) y los mails.
export const WHATSAPP_NUMBER = '5493517883076';
// Formato para mostrar, derivado de WHATSAPP_NUMBER: +54 9 351 788-3076
export const WHATSAPP_DISPLAY = WHATSAPP_NUMBER.replace(/^(\d{2})(\d)(\d{3})(\d{3})(\d{4})$/, '+$1 $2 $3 $4-$5');

export const TRANSFER_BANK = {
    banco: 'Banco Santander',
    cuenta: 'Caja de Ahorro en Pesos 064-371679/1',
    cbu: '0720064988000037167918',
    alias: 'volt.culture',
    titular: 'FRANCO EZEQUIEL MAYER',
    cuit: 'CUIT 20-39693593-8',
};
