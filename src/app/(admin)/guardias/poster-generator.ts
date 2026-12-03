import QRCode from "qrcode";

/**
 * Dimensiones de impresión del cartel oficial (proporción 3:4 fiel a la referencia del cliente).
 * 1800 × 2400 px equivale a 300 DPI en formato 15 × 20 cm y escala con total nitidez a Carta / A4.
 */
export const POSTER_WIDTH = 1800;
export const POSTER_HEIGHT = 2400;

/**
 * SVG del emblema circular y logotipo tipográfico INSULAE (extraído de public/images/logo_insulae.svg)
 * recolorizado en grafito oscuro con el subtítulo «SERVICIOS CONDOMINALES» de la referencia oficial.
 */
function buildInsulaeHeaderLogoSvg(): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 226.66 78.21" width="1140" height="393">
  <defs>
    <filter id="softShadow" x="-10%" y="-10%" width="125%" height="130%">
      <feDropShadow dx="0" dy="1.4" stdDeviation="1.4" flood-color="#000000" flood-opacity="0.32"/>
    </filter>
    <style>
      .brand { fill: #181716; }
      .sub {
        fill: #181716;
        font-family: "Plus Jakarta Sans", "Inter", "Helvetica Neue", Arial, sans-serif;
        font-size: 6.7px;
        font-weight: 700;
        letter-spacing: 2.15px;
      }
    </style>
  </defs>
  <g filter="url(#softShadow)">
    <g>
      <path class="brand" d="M37.92,11.85c-15.17,0-27.51,12.34-27.51,27.51s12.34,27.51,27.51,27.51,27.51-12.34,27.51-27.51-12.34-27.51-27.51-27.51ZM64.17,39.36c0,14.48-11.78,26.25-26.25,26.25s-26.25-11.78-26.25-26.25,11.78-26.25,26.25-26.25,26.25,11.78,26.25,26.25Z"/>
      <path class="brand" d="M37.92,15.02c-13.42,0-24.34,10.92-24.34,24.34s10.92,24.34,24.34,24.34,24.34-10.92,24.34-24.34-10.92-24.34-24.34-24.34ZM61.32,39.36c0,12.9-10.5,23.4-23.4,23.4s-23.4-10.5-23.4-23.4,10.5-23.4,23.4-23.4,23.4,10.5,23.4,23.4Z"/>
      <polygon class="brand" points="32.41 24.23 28.18 23.09 28.18 22.16 47.65 22.16 47.65 23.09 43.42 24.23 32.41 24.23"/>
      <polygon class="brand" points="43.42 54.5 47.65 55.63 47.65 56.57 28.18 56.57 28.18 55.63 32.41 54.5 43.42 54.5"/>
      <polygon class="brand" points="54.19 29.63 53.05 33.86 53.05 44.87 54.19 49.1 55.13 49.1 55.13 29.63 54.19 29.63"/>
      <polygon class="brand" points="20.71 29.63 20.71 49.1 21.65 49.1 22.79 44.87 22.79 33.86 21.65 29.63 20.71 29.63"/>
      <rect class="brand" x="36.58" y="25.37" width="2.3" height="7.62"/>
      <rect class="brand" x="32.3" y="45.93" width="2.3" height="7.43"/>
      <path class="brand" d="M43.15,25.37h-2.3v8.66h-6.25v-8.66h-2.3v8.66h-8.37v2.3h8.37v1.97h-8.37v2.3h8.37v1.97h-8.37v2.3h12.65v8.48h2.3v-8.48h13.04v-2.3h-8.76v-1.97h8.76v-2.3h-8.76v-1.97h8.76v-2.3h-8.76v-8.66ZM34.6,36.33h1.97v1.97h-1.97v-1.97ZM34.6,42.58v-1.97h1.97v1.97h-1.97ZM40.85,42.58h-1.97v-1.97h1.97v1.97ZM40.85,38.3h-1.97v-1.97h1.97v1.97Z"/>
      <rect class="brand" x="40.85" y="45.94" width="2.3" height="7.41"/>
      <circle class="brand" cx="37.88" cy="19.1" r="1.03"/>
      <circle class="brand" cx="17.68" cy="39.61" r="1.09"/>
      <circle class="brand" cx="58.21" cy="39.6" r="1.03"/>
      <circle class="brand" cx="37.84" cy="59.62" r="1.03"/>
    </g>
    <g>
      <polygon class="brand" points="106.45 23.85 109.33 24.42 109.33 39.78 97.97 23.02 91.47 23.02 91.47 23.85 94.38 24.42 94.38 43.93 91.47 44.5 91.47 45.33 98.55 45.33 98.55 44.5 95.64 43.93 95.64 26.09 108.94 45.57 108.98 45.63 110.55 45.63 110.55 24.42 113.47 23.85 113.47 23.02 106.45 23.02 106.45 23.85"/>
      <path class="brand" d="M123.58,31.46c-2.8-1.39-5.22-2.6-5.22-4.54,0-2.11,1.84-3.32,5.04-3.32,1.22,0,4.07.24,4.07,2.48,0,.92-.47,1.57-1.49,2.02l-.09.04.02.1c.19.98,1.01,1.6,2.1,1.6,1.38,0,2.34-1.05,2.34-2.56,0-2.34-2.07-4.7-6.68-4.7-4.85,0-8.1,2.35-8.1,5.84,0,3.13,3.24,4.8,6.37,6.42,3.17,1.63,6.15,3.18,6.15,6.08,0,2.28-2.05,3.75-5.22,3.75s-4.97-1.73-4.97-3.35c0-.94.48-1.6,1.33-1.82l.1-.03v-.1c-.04-1.02-.89-1.72-2.07-1.72-1.46,0-2.52,1.2-2.52,2.86,0,2.11,2.07,5.24,7.76,5.24,5.04,0,8.55-2.69,8.55-6.54s-3.97-6.01-7.48-7.76Z"/>
      <path class="brand" d="M147.76,23.85l2.91.57v12.66c0,4.88-1.99,7.26-6.08,7.26-5.24,0-5.91-3.63-5.91-6.79v-13.13l2.88-.57v-.83h-9.48v.83l2.91.57v13.16c0,5.5,2.81,8.18,8.59,8.18s8.59-2.88,8.59-8.54v-12.79l2.91-.57v-.83h-7.33v.83Z"/>
      <polygon class="brand" points="169.65 44.21 162.34 44.21 162.34 24.42 165.25 23.85 165.25 23.02 155.78 23.02 155.78 23.85 158.69 24.42 158.69 43.93 155.78 44.5 155.78 45.33 172.4 45.33 172.4 38.93 171.63 38.93 169.65 44.21"/>
      <path class="brand" d="M184.77,22.71l-.03-.08h-1.49l-7.81,21.34-2.22.54v.82h6.15v-.83l-2.53-.49,2.07-5.83h7.24l1.91,5.86-2.22.46v.83h8.33v-.83l-2.11-.47-7.3-21.32ZM185.8,37.06h-6.48l3.39-9.48,3.09,9.48Z"/>
      <polygon class="brand" points="212.41 38.87 210.44 44.14 202.54 44.14 202.54 34.71 208.42 34.71 209.42 38.15 210.2 38.15 210.2 30.12 209.42 30.12 208.42 33.56 202.54 33.56 202.54 24.1 210.16 24.1 212.1 29.34 212.9 29.34 212.9 22.98 195.98 22.98 195.98 23.81 198.89 24.37 198.89 43.86 195.98 44.43 195.98 45.26 213.18 45.26 213.18 38.87 212.41 38.87"/>
      <polygon class="brand" points="76.96 23.75 79.77 24.51 86.9 24.51 89.74 23.75 89.74 22.93 76.96 22.93 76.96 23.75"/>
      <polygon class="brand" points="79.8 43.74 76.96 44.5 76.96 45.32 89.74 45.32 89.74 44.5 86.92 43.74 79.8 43.74"/>
      <rect class="brand" x="82.45" y="24.99" width="1.73" height="18.26"/>
      <rect class="brand" x="79.7" y="24.99" width="1.73" height="18.26"/>
      <rect class="brand" x="85.2" y="24.99" width="1.73" height="18.26"/>
    </g>
    <text x="145" y="59.4" text-anchor="middle" class="sub">SERVICIOS  CONDOMINALES</text>
  </g>
</svg>`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo cargar el recurso gráfico del cartel."));
    img.src = src;
  });
}

/**
 * Dibuja la cenefa arquitectónica geométrica inferior de la referencia visual del cliente.
 */
function drawBottomArchitecturalBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  bandY: number,
  bandHeight: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, bandY, width, bandHeight);
  ctx.clip();

  // Fondo base oscuro piedra-bronce
  const bgGrad = ctx.createLinearGradient(0, bandY, 0, bandY + bandHeight);
  bgGrad.addColorStop(0, "#4c433a");
  bgGrad.addColorStop(1, "#332c26");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, bandY, width, bandHeight);

  // Patrón geométrico de rombos/bloques arquitectónicos inclinados
  const tileW = 225;
  const tileH = bandHeight;

  for (let x = -tileW; x < width + tileW; x += tileW) {
    // Faceta clara izquierda
    ctx.fillStyle = "#5c5147";
    ctx.beginPath();
    ctx.moveTo(x + 24, bandY);
    ctx.lineTo(x + 114, bandY);
    ctx.lineTo(x + 178, bandY + tileH * 0.56);
    ctx.lineTo(x + 132, bandY + tileH);
    ctx.lineTo(x + 42, bandY + tileH);
    ctx.lineTo(x + 88, bandY + tileH * 0.56);
    ctx.closePath();
    ctx.fill();

    // Faceta media derecha
    ctx.fillStyle = "#483f37";
    ctx.beginPath();
    ctx.moveTo(x + 124, bandY);
    ctx.lineTo(x + 210, bandY);
    ctx.lineTo(x + 160, bandY + tileH * 0.5);
    ctx.lineTo(x + 216, bandY + tileH);
    ctx.lineTo(x + 142, bandY + tileH);
    ctx.lineTo(x + 186, bandY + tileH * 0.56);
    ctx.closePath();
    ctx.fill();

    // Trazos estructurales oscuros en relieve
    ctx.strokeStyle = "#181411";
    ctx.lineWidth = 10;
    ctx.lineJoin = "miter";

    ctx.beginPath();
    ctx.moveTo(x + 24, bandY);
    ctx.lineTo(x + 88, bandY + tileH * 0.56);
    ctx.lineTo(x + 42, bandY + tileH);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 114, bandY);
    ctx.lineTo(x + 178, bandY + tileH * 0.56);
    ctx.lineTo(x + 132, bandY + tileH);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 76, bandY + tileH * 0.45);
    ctx.lineTo(x + 164, bandY + tileH * 0.45);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 184, bandY + tileH * 0.28);
    ctx.lineTo(x + 242, bandY + tileH * 0.28);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x + 168, bandY + tileH * 0.78);
    ctx.lineTo(x + 230, bandY + tileH * 0.78);
    ctx.stroke();
  }

  // Sombra superior interior sutil bajo el borde de la cenefa
  const topShadow = ctx.createLinearGradient(0, bandY, 0, bandY + 22);
  topShadow.addColorStop(0, "rgba(0,0,0,0.35)");
  topShadow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topShadow;
  ctx.fillRect(0, bandY, width, 22);

  ctx.restore();
}

/**
 * Genera el Data URL PNG en alta resolución (1800 × 2400 px) del cartel oficial
 * vinculado directamente al `qrToken` oficial vigente de Val'Quirico.
 */
export async function generateOfficialQrPosterPngDataUrl(qrToken: string): Promise<string> {
  // 1. Generar el QR oficial en alta resolución y máximo contraste (sin márgenes internos; el marco blanco da la zona de silencio)
  const highResQrUrl = await QRCode.toDataURL(qrToken, {
    width: 1024,
    margin: 0,
    errorCorrectionLevel: "H",
    color: {
      dark: "#141414",
      light: "#ffffff",
    },
  });

  const logoSvgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(buildInsulaeHeaderLogoSvg())}`;

  const [qrImg, logoImg] = await Promise.all([
    loadImage(highResQrUrl),
    loadImage(logoSvgDataUrl),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = POSTER_WIDTH;
  canvas.height = POSTER_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("No se pudo inicializar el lienzo para generar el cartel PNG.");
  }

  // 2. Fondo taupe / piedra cálido igual a la referencia del cliente
  ctx.fillStyle = "#746c65";
  ctx.fillRect(0, 0, POSTER_WIDTH, POSTER_HEIGHT);

  // 3. Logotipo INSULAE SERVICIOS CONDOMINALES centrado en la parte superior
  const logoDrawW = 1220;
  const logoDrawH = Math.round((logoDrawW * 78.21) / 226.66);
  const logoX = Math.round((POSTER_WIDTH - logoDrawW) / 2);
  const logoY = 165;
  ctx.drawImage(logoImg, logoX, logoY, logoDrawW, logoDrawH);

  // 4. Línea divisoria horizontal blanca fina
  const dividerW = Math.round(POSTER_WIDTH * 0.68);
  const dividerX = Math.round((POSTER_WIDTH - dividerW) / 2);
  const dividerY = 635;
  ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
  ctx.fillRect(dividerX, dividerY, dividerW, 4);

  // 5. Tarjeta blanca cuadrada con sombra suave y QR centrado sin deformación
  const cardSize = 980;
  const cardX = Math.round((POSTER_WIDTH - cardSize) / 2);
  const cardY = 745;
  const quietZone = 74;
  const qrDrawSize = cardSize - quietZone * 2;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.34)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetX = 12;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(cardX, cardY, cardSize, cardSize);
  ctx.restore();

  // Dibujo nítido del QR (imageSmoothingEnabled = false evita bordes borrosos al imprimir)
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qrImg, cardX + quietZone, cardY + quietZone, qrDrawSize, qrDrawSize);
  ctx.restore();

  // 6. Texto inferior blanco en dos líneas (fiel a la referencia)
  ctx.save();
  ctx.fillStyle = "#f7f6f4";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = '600 84px "Plus Jakarta Sans", "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.fillText("ESCANEA EL CÓDIGO", POSTER_WIDTH / 2, 1895);
  ctx.fillText("PARA ACCEDER", POSTER_WIDTH / 2, 2005);
  ctx.restore();

  // 7. Cenefa arquitectónica inferior
  const bandHeight = 205;
  drawBottomArchitecturalBand(ctx, POSTER_WIDTH, POSTER_HEIGHT - bandHeight, bandHeight);

  return canvas.toDataURL("image/png");
}
