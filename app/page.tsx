'use client';

import { useEffect, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

type Halte = { nama: string };
type Leg = {
  tipe: 'walk' | 'wait' | 'ride';
  instruksi: string;
  waktu?: string;
  kendaraan?: string;
  arah?: string;
  jmlHalte?: number;
  halteDetail?: Halte[];
};
type Rute = {
  id: number;
  label: string;
  waktu: string;
  tiba: string;
  harga: number; // STATE BARU: Menyimpan total harga perjalanan
  kombinasi: string[];
  titikTransit: [number, number][]; 
  legs: Leg[];
};

export default function Home() {
  const mapContainer = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const transitMarkersRef = useRef<maplibregl.Marker[]>([]);
  
  const [asal, setAsal] = useState('');
  const [tujuan, setTujuan] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingGPS, setLoadingGPS] = useState(false);
  const [hasilRute, setHasilRute] = useState<Rute[]>([]);
  
  const [asalGPS, setAsalGPS] = useState<[number, number] | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [expandedLeg, setExpandedLeg] = useState<string | null>(null);

  // Fungsi helper untuk memformat angka menjadi format Rupiah standar Indonesia
  const formatRupiah = (angka: number) => {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0
    }).format(angka);
  };

  useEffect(() => {
    if (!mapContainer.current) return;
    mapRef.current = new maplibregl.Map({
      container: mapContainer.current,
      style: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json', 
      center: [106.8456, -6.2088], 
      zoom: 12
    });
    return () => mapRef.current?.remove();
  }, []);

  useEffect(() => {
    if (selectedRouteId !== null) {
      const selectedRoute = hasilRute.find(r => r.id === selectedRouteId);
      if (selectedRoute) addTransitMarkers(selectedRoute.titikTransit);
    } else {
      transitMarkersRef.current.forEach(m => m.remove());
      transitMarkersRef.current = [];
    }
  }, [selectedRouteId, hasilRute]);

  const getAddressFromCoords = async (lat: number, lon: number) => {
    try {
      const response = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`);
      const data = await response.json();
      if (data.display_name) {
        const parts = data.display_name.split(', ');
        return parts.slice(0, 4).join(', '); 
      }
      return `${lat}, ${lon}`;
    } catch (error) {
      return `${lat}, ${lon}`;
    }
  };

  const handleGunakanGPS = () => {
    if (!navigator.geolocation) {
      return alert('Browser Anda tidak mendukung fitur GPS.');
    }
    setLoadingGPS(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const alamat = await getAddressFromCoords(latitude, longitude);
        
        setAsal(alamat); 
        setAsalGPS([longitude, latitude]); 
        setLoadingGPS(false);

        if (mapRef.current) {
          mapRef.current.flyTo({ center: [longitude, latitude], zoom: 16 });
          markersRef.current.forEach(m => m.remove());
          const markerCurrent = new maplibregl.Marker({ color: '#3b82f6' }).setLngLat([longitude, latitude]).addTo(mapRef.current);
          markersRef.current.push(markerCurrent);
        }
      },
      () => {
        alert('Gagal mendapatkan lokasi.');
        setLoadingGPS(false);
      }
    );
  };

  const getCoordinates = async (namaTempat: string) => {
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${namaTempat}, Jakarta, Indonesia&limit=1`);
      const data = await res.json();
      return data && data.length > 0 ? [parseFloat(data[0].lon), parseFloat(data[0].lat)] : null;
    } catch { return null; }
  };

  const drawRoute = async (start: number[], end: number[]) => {
    if (!mapRef.current) return;
    try {
      const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${start[0]},${start[1]};${end[0]},${end[1]}?overview=full&geometries=geojson`);
      const data = await res.json();
      const routeGeoJSON = data.routes[0].geometry;

      if (mapRef.current.getSource('jalur-rute')) {
        (mapRef.current.getSource('jalur-rute') as maplibregl.GeoJSONSource).setData(routeGeoJSON);
      } else {
        mapRef.current.addSource('jalur-rute', { type: 'geojson', data: routeGeoJSON });
        mapRef.current.addLayer({
          id: 'garis-rute', type: 'line', source: 'jalur-rute',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: { 'line-color': '#e76f51', 'line-width': 5, 'line-opacity': 0.9 }
        });
      }
    } catch (e) {}
  };

  const addTransitMarkers = (coordsArray: [number, number][]) => {
    if (!mapRef.current) return;
    transitMarkersRef.current.forEach(m => m.remove());
    transitMarkersRef.current = [];

    coordsArray.forEach(coord => {
      const el = document.createElement('div');
      el.className = 'w-5 h-5 bg-blue-600 rounded-full border-2 border-white shadow-md flex items-center justify-center';
      el.innerHTML = `<div class="w-2 h-2 bg-white rounded-full"></div>`;
      const marker = new maplibregl.Marker({ element: el }).setLngLat(coord).addTo(mapRef.current!);
      transitMarkersRef.current.push(marker);
    });
  };

  const handleCariRute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asal || !tujuan) return;
    
    setLoading(true);
    setHasilRute([]);
    setSelectedRouteId(null); 

    const koordAsal = asalGPS ? asalGPS : await getCoordinates(asal);
    const koordTujuan = await getCoordinates(tujuan);

    if (!koordAsal || !koordTujuan) {
      setLoading(false);
      return alert('Lokasi tidak ditemukan.');
    }

    if (mapRef.current) {
      markersRef.current.forEach(m => m.remove());
      markersRef.current = [];

      const markerAwal = new maplibregl.Marker({ color: '#22c55e' }).setLngLat(koordAsal as [number, number]).addTo(mapRef.current);
      const markerAkhir = new maplibregl.Marker({ color: '#ef4444' }).setLngLat(koordTujuan as [number, number]).addTo(mapRef.current);
      markersRef.current.push(markerAwal, markerAkhir);

      await drawRoute(koordAsal, koordTujuan);
      
      const bounds = new maplibregl.LngLatBounds(koordAsal as [number, number], koordAsal as [number, number]);
      bounds.extend(koordTujuan as [number, number]);
      
      mapRef.current.fitBounds(bounds, { 
        padding: { top: 80, bottom: 80, left: 450, right: 80 }, 
        duration: 1200 
      });
      
      setTimeout(() => {
        const mockData: Rute[] = [
          {
            id: 1,
            label: "Rute Rekomendasi 1",
            waktu: "1 Jam 15 Menit",
            tiba: "18:20",
            harga: 3500, // Harga Integrasi TJ + Mikrotrans
            kombinasi: ["JAK.25", "7", "5"],
            titikTransit: [
              [(koordAsal[0] + koordTujuan[0]) / 2, (koordAsal[1] + koordTujuan[1]) / 2.1], 
              [(koordAsal[0] + koordTujuan[0]) / 2.05, (koordAsal[1] + koordTujuan[1]) / 1.9] 
            ],
            legs: [
              { tipe: 'walk', instruksi: 'Jalan ke Simpang Cijantung', waktu: '5 mnt' },
              { tipe: 'wait', kendaraan: 'JAK.25', instruksi: 'Tunggu JAK.25', waktu: '17:10' },
              { tipe: 'ride', kendaraan: 'JAK.25', arah: 'Pasar Rebo', waktu: '15 mnt', jmlHalte: 4, instruksi: 'Naik ke Flyover Raya Bogor', halteDetail: [{nama: 'Simpang Cijantung'}, {nama: 'Kec. Ps Rebo'}, {nama: 'Kalisari'}, {nama: 'Flyover Raya Bogor'}] },
              { tipe: 'wait', kendaraan: '7', instruksi: 'Tunggu 7', waktu: '17:30' },
              { tipe: 'ride', kendaraan: '7', arah: 'Kampung Melayu', waktu: '30 mnt', jmlHalte: 10, instruksi: 'Naik ke Kp. Melayu', halteDetail: [{nama: 'Flyover Raya Bogor'}, {nama: 'Kramat Jati'}, {nama: 'Cililitan'}, {nama: 'BNN'}, {nama: 'Kp. Melayu'}] },
              { tipe: 'wait', kendaraan: '5', instruksi: 'Tunggu 5', waktu: '18:05' },
              { tipe: 'ride', kendaraan: '5', arah: 'Ancol', waktu: '14 mnt', jmlHalte: 5, instruksi: 'Naik ke Ancol', halteDetail: [{nama: 'Kp. Melayu'}, {nama: 'Matraman'}, {nama: 'Senen'}, {nama: 'Pasar Baru'}, {nama: 'Ancol'}] },
              { tipe: 'walk', instruksi: 'Jalan ke Gerbang Ancol', waktu: '1 mnt' }
            ]
          },
          {
            id: 2,
            label: "Alternatif Lebih Sedikit Jalan",
            waktu: "1 Jam 30 Menit",
            tiba: "18:35",
            harga: 3500, // Harga Standar TransJakarta
            kombinasi: ["7A", "5"],
            titikTransit: [
              [(koordAsal[0] + koordTujuan[0]) / 2, (koordAsal[1] + koordTujuan[1]) / 2]
            ],
            legs: [
              { tipe: 'walk', instruksi: 'Jalan ke Halte Ps. Rebo', waktu: '10 mnt' },
              { tipe: 'wait', kendaraan: '7A', instruksi: 'Tunggu 7A', waktu: '17:15' },
              { tipe: 'ride', kendaraan: '7A', arah: 'Kp. Melayu', waktu: '40 mnt', jmlHalte: 8, instruksi: 'Naik ke Kp. Melayu', halteDetail: [{nama: 'Ps Rebo'}, {nama: 'Cililitan'}, {nama: 'BNN'}, {nama: 'Kp. Melayu'}] },
              { tipe: 'wait', kendaraan: '5', instruksi: 'Tunggu 5', waktu: '18:00' },
              { tipe: 'ride', kendaraan: '5', arah: 'Ancol', waktu: '20 mnt', jmlHalte: 5, instruksi: 'Naik ke Ancol', halteDetail: [{nama: 'Kp. Melayu'}, {nama: 'Senen'}, {nama: 'Ancol'}] }
            ]
          }
        ];
        
        setHasilRute(mockData);
        setLoading(false);
      }, 800);
    }
  };

  const ruteAktif = hasilRute.find(r => r.id === selectedRouteId);

  return (
    <div className="w-full h-screen flex flex-col font-sans">
      <header className="bg-[#ff5a5f] text-white p-4 text-xl font-bold shadow-md z-20 flex items-center gap-2">
        <span className="bg-white text-[#ff5a5f] rounded-full w-6 h-6 flex items-center justify-center text-sm">M</span>
        <span>Tracker TransJakarta</span>
      </header>

      <div className="flex-1 flex flex-row overflow-hidden relative">
        <div className="w-[420px] bg-white shadow-2xl flex flex-col z-10 border-r border-gray-200">
          
          <div className="p-5 bg-[#232323] text-white flex flex-col gap-4">
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-[11px] font-bold text-gray-400 tracking-wider">LOKASI AWAL</label>
                <button type="button" onClick={handleGunakanGPS} className="text-[11px] text-[#ff5a5f] hover:text-red-400 font-bold flex items-center gap-1">
                  {loadingGPS ? 'Mendeteksi...' : '📍 Gunakan Lokasi Saat Ini'}
                </button>
              </div>
              <input 
                type="text" 
                placeholder="Cth: Cijantung" 
                className="w-full border-none rounded p-2.5 text-sm text-gray-900 bg-white focus:ring-2 focus:ring-[#ff5a5f]" 
                value={asal} 
                onChange={(e) => {
                  setAsal(e.target.value);
                  setAsalGPS(null);
                }} 
              />
            </div>

            <div>
              <label className="text-[11px] font-bold text-gray-400 mb-1.5 block tracking-wider">TUJUAN</label>
              <input type="text" placeholder="Cth: Ancol" className="w-full border-none rounded p-2.5 text-sm text-gray-900 bg-white focus:ring-2 focus:ring-[#ff5a5f]" value={tujuan} onChange={(e) => setTujuan(e.target.value)} />
            </div>

            <button onClick={handleCariRute} disabled={loading} className="w-full bg-[#ff5a5f] text-white font-bold py-3 rounded hover:bg-red-500 transition mt-2 disabled:opacity-50">
              {loading ? 'Mencari Rute...' : 'Cari Rute'}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto bg-[#f8f9fa]">
            
            {/* VIEW 1: DAFTAR PILIHAN RUTE */}
            {hasilRute.length > 0 && selectedRouteId === null && (
              <div className="p-4 flex flex-col gap-3">
                <h3 className="text-sm font-bold text-gray-700 mb-2">Pilih Rute Terbaik:</h3>
                {hasilRute.map(rute => (
                  <div 
                    key={rute.id} 
                    onClick={() => setSelectedRouteId(rute.id)}
                    className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm hover:shadow-md hover:border-blue-400 cursor-pointer transition"
                  >
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <span className="block font-bold text-lg text-gray-900">{rute.waktu}</span>
                        <span className="text-xs text-gray-500 font-medium">Tiba pukul {rute.tiba}</span>
                      </div>
                      {/* TAMPILAN HARGA DI KARTU RUTE */}
                      <div className="bg-green-100 text-green-800 border border-green-200 px-2 py-1.5 rounded font-bold text-xs shadow-sm">
                        {formatRupiah(rute.harga)}
                      </div>
                    </div>
                    <div className="flex items-center flex-wrap gap-2 text-xs font-bold">
                      {rute.kombinasi.map((k, i) => (
                        <div key={i} className="flex items-center gap-1">
                          <span className="bg-blue-100 text-blue-800 border border-blue-200 px-2 py-1 rounded">
                            🚌 {k}
                          </span>
                          {i < rute.kombinasi.length - 1 && <span className="text-gray-400 text-lg">›</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* VIEW 2: DETAIL TIMELINE RUTE */}
            {ruteAktif && (
              <div className="bg-white min-h-full">
                <div className="sticky top-0 bg-white z-30 p-4 border-b border-gray-200 shadow-sm">
                  <button 
                    onClick={() => setSelectedRouteId(null)}
                    className="text-blue-600 hover:text-blue-800 text-sm font-bold flex items-center gap-1 mb-3"
                  >
                    ← Kembali ke Pilihan
                  </button>
                  <div className="flex justify-between items-end">
                    <div>
                      <span className="font-bold text-2xl text-gray-900 block leading-none mb-1">{ruteAktif.waktu}</span>
                      <span className="text-sm text-gray-500 font-medium">Tiba {ruteAktif.tiba}</span>
                    </div>
                    {/* TAMPILAN HARGA DI DETAIL */}
                    <div className="text-lg font-black text-green-600">
                      {formatRupiah(ruteAktif.harga)}
                    </div>
                  </div>
                </div>

                <div className="p-4 pl-6 relative mt-2">
                  <div className="absolute left-[39px] top-6 bottom-6 w-0.5 bg-gray-300 z-0"></div>

                  {ruteAktif.legs.map((leg, idx) => {
                    const legId = `${ruteAktif.id}-${idx}`;
                    const isExpanded = expandedLeg === legId;

                    return (
                      <div key={idx} className="relative z-10 mb-7 pl-12">
                        <div className="absolute left-0 top-0 w-7 h-7 bg-white rounded-full border border-gray-300 flex items-center justify-center text-sm z-20 shadow-sm">
                          {leg.tipe === 'walk' ? '🚶' : leg.tipe === 'wait' ? '🕒' : '🚌'}
                        </div>

                        {leg.tipe === 'wait' && (
                          <div className="text-sm">
                            <span className="text-gray-500 font-medium">Tunggu kedatangan</span>
                            <div className="mt-1.5">
                              <span className="font-bold bg-blue-100 text-blue-800 border border-blue-200 px-2.5 py-1 rounded shadow-sm inline-flex items-center gap-1">
                                🚌 {leg.kendaraan}
                              </span>
                            </div>
                            <div className="text-xs text-blue-600 font-bold mt-1.5">{leg.waktu}</div>
                          </div>
                        )}

                        {leg.tipe === 'ride' && (
                          <div className="text-sm mt-1">
                            <span className="text-gray-500 font-medium">Naik ke arah</span>
                            <div className="font-bold text-gray-900 text-base">{leg.arah}</div>
                            
                            <button 
                              onClick={() => setExpandedLeg(isExpanded ? null : legId)}
                              className="text-blue-600 text-xs mt-1.5 hover:underline font-bold text-left flex items-center gap-1 focus:outline-none bg-blue-50 px-2 py-1 rounded"
                            >
                              {leg.jmlHalte} Halte • {leg.waktu} {isExpanded ? '▲' : '▼'}
                            </button>

                            {isExpanded && leg.halteDetail && (
                              <div className="mt-3 ml-2 border-l-2 border-blue-400 pl-4 py-1 flex flex-col gap-3 relative">
                                {leg.halteDetail.map((h, i) => (
                                  <div key={i} className="text-xs font-medium text-gray-700 relative flex items-center">
                                    <div className="absolute -left-[21px] w-2.5 h-2.5 bg-blue-500 rounded-full border border-white shadow-sm"></div>
                                    {h.nama}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {leg.tipe === 'walk' && (
                          <div className="text-sm mt-1">
                            <span className="text-gray-500 font-medium">Jalan kaki ke</span>
                            <div className="font-bold text-gray-900 text-base">{leg.instruksi.replace('Jalan ke ', '')}</div>
                            <div className="text-xs text-gray-500 font-medium mt-1">Est. {leg.waktu}</div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!loading && hasilRute.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-gray-400 text-sm">
                <span className="text-4xl mb-3 opacity-50">📍</span>
                Pencarian rute akan muncul di sini
              </div>
            )}
          </div>
        </div>

        <div ref={mapContainer} className="flex-1 bg-gray-200" />
      </div>
    </div>
  );
}