export interface CompressedImageResult {
  id: string;
  name: string;
  mimeType: string;
  data: string;
  previewUrl: string;
  sizeKB: number;
  sourceFile?: File;
}

export async function compressStudyImage(
  file: File,
  maxWidth = 1280,
  quality = 0.78
): Promise<CompressedImageResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`${file.name} 파일을 읽는 중 오류가 발생했습니다.`));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () =>
        reject(new Error(`${file.name} 이미지를 불러올 수 없습니다. JPG/PNG 사진으로 시도해 주세요.`));
      img.onload = () => {
        const longEdge = Math.max(img.width, img.height);
        const scale = longEdge > maxWidth ? maxWidth / longEdge : 1;
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('이미지 처리 컨텍스트를 초기화할 수 없습니다.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let currentQuality = quality;
        let dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
        let base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
        // Ensure individual image stays compact (~<= 450KB) for smooth multi-photo batching
        if (base64.length > 600_000 && currentQuality > 0.65) {
          currentQuality = 0.68;
          dataUrl = canvas.toDataURL('image/jpeg', currentQuality);
          base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
        }

        const sizeKB = Math.round((base64.length * 3) / 4 / 1024);
        resolve({
          id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          mimeType: 'image/jpeg',
          data: base64,
          previewUrl: dataUrl,
          sizeKB,
          sourceFile: file,
        });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
