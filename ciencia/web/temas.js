// Lista compartida por la interfaz y el servidor.
export const IDIOMAS = { es: 'Español', en: 'English', pt: 'Português', fr: 'Français', de: 'Deutsch', it: 'Italiano' };

const t = (id, nombre, icono, es, en, pt, fr, de, it) => ({ id, nombre, icono, terminos: { es, en, pt, fr, de, it } });

// Palabras que también delatan el tema en noticias de medios generales (es e inglés).
export const AFINES = {
  espacio: ['space', 'galax', 'planet', 'telescop', 'exoplanet', 'astronom', 'espacial'],
  medicina: ['vaccine', 'cancer', 'disease', 'drug', 'patient', 'vacuna', 'enfermedad', 'paciente', 'fármaco'],
  fisica: ['quantum', 'particle', 'physic', 'cuántic', 'partícula', 'físic'],
  clima: ['climate', 'warming', 'emission', 'clima', 'calentamiento', 'emisiones'],
  ia: ['machine learning', 'neural network', 'artificial intelligence', 'inteligencia artificial', 'aprendizaje automático'],
  biologia: ['species', 'gene', 'cell', 'protein', 'especie', 'célula', 'proteína'],
  neurociencia: ['brain', 'neuron', 'cerebr', 'neurona'],
  energia: ['battery', 'solar cell', 'fusion', 'renewable', 'batería', 'fusión', 'renovable'],
  arqueologia: ['archaeolog', 'fossil', 'ancient', 'arqueolog', 'fósil'],
  oceanos: ['ocean', 'marine', 'coral', 'océano', 'marino'],
};

export const TEMAS = [
  t('espacio', 'Espacio', '🔭', 'astronomía', 'astronomy', 'astronomia', 'astronomie', 'Astronomie', 'astronomia'),
  t('medicina', 'Medicina', '🧬', 'tratamiento', 'therapy', 'tratamento', 'traitement', 'Therapie', 'terapia'),
  t('fisica', 'Física', '⚛️', 'física', 'physics', 'física', 'physique', 'Physik', 'fisica'),
  t('clima', 'Clima', '🌍', 'cambio climático', 'climate change', 'mudança climática', 'changement climatique', 'Klimawandel', 'cambiamento climatico'),
  t('ia', 'Inteligencia artificial', '🤖', 'inteligencia artificial', 'artificial intelligence', 'inteligência artificial', 'intelligence artificielle', 'künstliche Intelligenz', 'intelligenza artificiale'),
  t('biologia', 'Biología', '🌱', 'biología', 'biology', 'biologia', 'biologie', 'Biologie', 'biologia'),
  t('neurociencia', 'Neurociencia', '🧠', 'cerebro', 'neuroscience', 'cérebro', 'cerveau', 'Gehirn', 'cervello'),
  t('energia', 'Energía', '⚡', 'energía renovable', 'renewable energy', 'energia renovável', 'énergie renouvelable', 'erneuerbare Energie', 'energia rinnovabile'),
  t('arqueologia', 'Arqueología', '🏺', 'arqueología', 'archaeology', 'arqueologia', 'archéologie', 'Archäologie', 'archeologia'),
  t('oceanos', 'Océanos', '🌊', 'océano', 'ocean', 'oceano', 'océan', 'Ozean', 'oceano'),
];
