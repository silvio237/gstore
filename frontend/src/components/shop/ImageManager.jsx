import { useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Link2, Star, X, Loader2 } from "lucide-react";
import { api, errMsg } from "../../lib/api";

export const ImageManager = ({ images, setImages }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(0);
  const [link, setLink] = useState("");

  const upload = async (files) => {
    const list = Array.from(files || []);
    setBusy(list.length);
    for (const f of list) {
      try {
        const fd = new FormData();
        fd.append("file", f);
        const { data } = await api.post("/admin/upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
        setImages((prev) => [...prev, data.url]);
      } catch (e) {
        toast.error(`${f.name} : ${errMsg(e)}`);
      }
      setBusy((b) => b - 1);
    }
    if (input.current) input.current.value = "";
  };

  const addLink = () => {
    if (!link.trim().startsWith("http")) return toast.error("Lien invalide");
    setImages((prev) => [...prev, link.trim()]);
    setLink("");
  };
  const makeMain = (i) => setImages((prev) => [prev[i], ...prev.filter((_, j) => j !== i)]);
  const removeAt = (i) => setImages((prev) => prev.filter((_, j) => j !== i));

  return (
    <div className="space-y-3" data-testid="image-manager">
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
        {images.map((u, i) => (
          <div key={u + i} className={`relative aspect-square bg-neutral-100 border-2 ${i === 0 ? "border-neutral-950" : "border-transparent"}`} data-testid={`pf-image-${i}`}>
            <img src={u} alt="" className="w-full h-full object-cover" />
            {i === 0 && <span className="absolute bottom-0 inset-x-0 bg-neutral-950 text-[#D4FF00] text-[9px] font-bold uppercase text-center">Principale</span>}
            <button type="button" onClick={() => removeAt(i)} className="absolute top-1 right-1 bg-white w-6 h-6 flex items-center justify-center" data-testid={`pf-image-remove-${i}`}><X className="w-3 h-3" /></button>
            {i > 0 && <button type="button" onClick={() => makeMain(i)} className="absolute top-1 left-1 bg-white w-6 h-6 flex items-center justify-center" title="Mettre en principale" data-testid={`pf-image-main-${i}`}><Star className="w-3 h-3" /></button>}
          </div>
        ))}
        {Array.from({ length: busy }).map((_, i) => (
          <div key={`b${i}`} className="aspect-square bg-neutral-100 flex items-center justify-center"><Loader2 className="w-5 h-5 animate-spin" /></div>
        ))}
        <button type="button" onClick={() => input.current?.click()} className="aspect-square border-2 border-dashed border-neutral-400 flex flex-col items-center justify-center gap-1 text-xs font-bold uppercase hover:border-neutral-950" data-testid="pf-upload-btn">
          <Camera className="w-6 h-6" /> Ajouter
        </button>
      </div>
      <input ref={input} type="file" accept="image/*" multiple className="hidden" onChange={(e) => upload(e.target.files)} data-testid="pf-upload-input" />
      <p className="text-xs text-neutral-500">Depuis votre téléphone : photothèque ou appareil photo. JPG, PNG, WEBP ou HEIC, 15 Mo max.</p>
      <div className="flex gap-2">
        <input className="input h-9" placeholder="…ou coller un lien d'image (https://)" value={link} onChange={(e) => setLink(e.target.value)} data-testid="pf-image-link" />
        <button type="button" className="btn-outline btn-sm h-9" onClick={addLink} data-testid="pf-image-link-add"><Link2 className="w-4 h-4" /></button>
      </div>
    </div>
  );
};
