# Koza

Hiçbir dış API veya sunucu anahtarı kullanmadan tamamen tarayıcınızda çalışan, yazdığınız her kelimeden ve öğrettiğiniz ilişkilerden kendi kendine gelişen yerel bir zihin sistemi (PWA).

## Özellikler

- **Sıfır dış API**: Tüm dil çözümleme, vektör hizalama, çağrışım ağı ve cümle üretimi cihazınızda çalışır.
- **Türkçe ek ve yazım toleransı**: Kök bulma, Damerau-Levenshtein benzerliği ve karakter n-gram vektörleriyle yakın/hatalı yazılmış kelimeleri de algılar.
- **Larvadan kelebeğe evrim**: Kavram sayısı, bağlantılar, kurallar, geri bildirimler ve öz-eğitim döngülerine göre Yumurta → Larva → Tırtıl → Koza → Kelebek evrelerinden geçer.
- **Canlı Zihin Ağı**: Etkileşimli HTML5 Canvas üzerinde düğümleri inceleyin, sürükleyin ve doğrudan sinaptik bağ ekleyin.
- **Öz-Eğitim Döngüsü**: Örtük bağ çıkarımı, vektör hizalama, budama ve içsel düşünce üretimi ile kendi kendine pekiştirme.
- **PWA & Çevrimdışı Destek**: Ana ekrana yüklenebilir, internet olmadan da yerel bellekle çalışmaya devam eder.
- **Yedekleme**: Hafızanızı JSON olarak dışa/içe aktarabilirsiniz.

## GitHub Pages ile Yayına Alma

1. Bu projeyi yeni bir GitHub deposuna (`main` dalına) gönderin.
2. Deponuzda **Settings → Pages → Build and deployment → Source** bölümünü **GitHub Actions** olarak seçin.
3. Dahili `.github/workflows/deploy.yml` iş akışı otomatik olarak çalışır ve uygulamayı `https://<kullanici-adi>.github.io/<depo-adi>/` adresinde canlıya alır.

## Yerel Geliştirme

```bash
npm install
npm run dev
npm run build
```
