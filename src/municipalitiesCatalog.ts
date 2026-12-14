// Catálogo oficial INEGI Marco Geoestadístico (Fase 7 RUTA):
// - 217 municipios oficiales del Estado de Puebla (21001..21217)
// - 60 municipios oficiales del Estado de Tlaxcala (29001..29060)
// Punto de operación inicial: San Bernabé Temoxtitla, Ocoyucan, Puebla (21106).

export type CoverageStateName = "Puebla" | "Tlaxcala";
export type CoverageStateCode = "21" | "29";

export interface CoverageMunicipality {
  inegiCode: string;
  stateCode: CoverageStateCode;
  stateName: CoverageStateName;
  municipalityCode: string;
  name: string;
  seatName: string;
  isInitialHub: boolean;
  initialLocality: string | null;
}

export const INITIAL_OPERATING_HUB = {
  inegiCode: "21106",
  stateCode: "21" as const,
  stateName: "Puebla" as const,
  municipalityCode: "106",
  municipalityName: "Ocoyucan",
  seatName: "Santa Clara Ocoyucan",
  locality: "San Bernabé Temoxtitla",
  fullLabel: "San Bernabé Temoxtitla, Ocoyucan, Puebla",
  latitude: 18.9692,
  longitude: -98.2481
};

export const PUEBLA_MUNICIPALITY_COUNT = 217;
export const TLAXCALA_MUNICIPALITY_COUNT = 60;
export const TOTAL_COVERAGE_MUNICIPALITY_COUNT = 277;

export const COVERAGE_MUNICIPALITIES: readonly CoverageMunicipality[] = [
  {
    "inegiCode": "21001",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "001",
    "name": "Acajete",
    "seatName": "Acajete",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21002",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "002",
    "name": "Acateno",
    "seatName": "San José Acateno",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21003",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "003",
    "name": "Acatlán",
    "seatName": "Acatlán de Osorio",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21004",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "004",
    "name": "Acatzingo",
    "seatName": "Acatzingo de Hidalgo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21005",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "005",
    "name": "Acteopan",
    "seatName": "Acteopan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21006",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "006",
    "name": "Ahuacatlán",
    "seatName": "Ahuacatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21007",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "007",
    "name": "Ahuatlán",
    "seatName": "Ahuatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21008",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "008",
    "name": "Ahuazotepec",
    "seatName": "Ahuazotepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21009",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "009",
    "name": "Ahuehuetitla",
    "seatName": "Ahuehuetitla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21010",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "010",
    "name": "Ajalpan",
    "seatName": "Ajalpan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21011",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "011",
    "name": "Albino Zertuche",
    "seatName": "Acaxtlahuacán de Albino Zertuche",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21012",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "012",
    "name": "Aljojuca",
    "seatName": "Aljojuca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21013",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "013",
    "name": "Altepexi",
    "seatName": "Altepexi",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21014",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "014",
    "name": "Amixtlán",
    "seatName": "Amixtlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21015",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "015",
    "name": "Amozoc",
    "seatName": "Amozoc de Mota",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21016",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "016",
    "name": "Aquixtla",
    "seatName": "Aquixtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21017",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "017",
    "name": "Atempan",
    "seatName": "Atempan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21018",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "018",
    "name": "Atexcal",
    "seatName": "Atexcal",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21019",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "019",
    "name": "Atlixco",
    "seatName": "Atlixco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21020",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "020",
    "name": "Atoyatempan",
    "seatName": "Atoyatempan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21021",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "021",
    "name": "Atzala",
    "seatName": "Atzala",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21022",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "022",
    "name": "Atzitzihuacán",
    "seatName": "Atzitzihuacán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21023",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "023",
    "name": "Atzitzintla",
    "seatName": "Atzitzintla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21024",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "024",
    "name": "Axutla",
    "seatName": "Axutla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21025",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "025",
    "name": "Ayotoxco de Guerrero",
    "seatName": "Ayotoxco de Guerrero",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21026",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "026",
    "name": "Calpan",
    "seatName": "Calpan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21027",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "027",
    "name": "Caltepec",
    "seatName": "Caltepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21028",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "028",
    "name": "Camocuautla",
    "seatName": "Camocuautla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21029",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "029",
    "name": "Caxhuacán",
    "seatName": "Caxhuacán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21030",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "030",
    "name": "Coatepec",
    "seatName": "Coatepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21031",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "031",
    "name": "Coatzingo",
    "seatName": "Coatzingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21032",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "032",
    "name": "Cohetzala",
    "seatName": "Santa María Cohetzala",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21033",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "033",
    "name": "Cohuecan",
    "seatName": "Cohuecan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21034",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "034",
    "name": "Coronango",
    "seatName": "Santa María Coronango",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21035",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "035",
    "name": "Coxcatlán",
    "seatName": "Coxcatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21036",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "036",
    "name": "Coyomeapan",
    "seatName": "Coyomeapan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21037",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "037",
    "name": "Coyotepec",
    "seatName": "San Vicente Coyotepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21038",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "038",
    "name": "Cuapiaxtla de Madero",
    "seatName": "Cuapiaxtla de Madero",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21039",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "039",
    "name": "Cuautempan",
    "seatName": "San Esteban Cuautempan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21040",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "040",
    "name": "Cuautinchán",
    "seatName": "Cuautinchán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21041",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "041",
    "name": "Cuautlancingo",
    "seatName": "San Juan Cuautlancingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21042",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "042",
    "name": "Cuayuca de Andrade",
    "seatName": "San Pedro Cuayuca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21043",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "043",
    "name": "Cuetzalan del Progreso",
    "seatName": "Cuetzalan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21044",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "044",
    "name": "Cuyoaco",
    "seatName": "Cuyoaco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21045",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "045",
    "name": "Chalchicomula de Sesma",
    "seatName": "Ciudad Serdán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21046",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "046",
    "name": "Chapulco",
    "seatName": "Chapulco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21047",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "047",
    "name": "Chiautla",
    "seatName": "Chiautla de Tapia",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21048",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "048",
    "name": "Chiautzingo",
    "seatName": "San Lorenzo Chiautzingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21049",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "049",
    "name": "Chiconcuautla",
    "seatName": "Chiconcuautla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21050",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "050",
    "name": "Chichiquila",
    "seatName": "Chichiquila",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21051",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "051",
    "name": "Chietla",
    "seatName": "Chietla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21052",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "052",
    "name": "Chigmecatitlán",
    "seatName": "Chigmecatitlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21053",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "053",
    "name": "Chignahuapan",
    "seatName": "Chignahuapan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21054",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "054",
    "name": "Chignautla",
    "seatName": "Chignautla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21055",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "055",
    "name": "Chila",
    "seatName": "Chila",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21056",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "056",
    "name": "Chila de la Sal",
    "seatName": "Chila de la Sal",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21057",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "057",
    "name": "Honey",
    "seatName": "Honey",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21058",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "058",
    "name": "Chilchotla",
    "seatName": "Rafael J. García",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21059",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "059",
    "name": "Chinantla",
    "seatName": "Chinantla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21060",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "060",
    "name": "Domingo Arenas",
    "seatName": "Domingo Arenas",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21061",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "061",
    "name": "Eloxochitlán",
    "seatName": "Eloxochitlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21062",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "062",
    "name": "Epatlán",
    "seatName": "San Juan Epatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21063",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "063",
    "name": "Esperanza",
    "seatName": "Esperanza",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21064",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "064",
    "name": "Francisco Z. Mena",
    "seatName": "Metlaltoyuca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21065",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "065",
    "name": "General Felipe Ángeles",
    "seatName": "San Pablo de las Tunas",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21066",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "066",
    "name": "Guadalupe",
    "seatName": "Guadalupe",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21067",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "067",
    "name": "Guadalupe Victoria",
    "seatName": "Guadalupe Victoria",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21068",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "068",
    "name": "Hermenegildo Galeana",
    "seatName": "Bienvenido",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21069",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "069",
    "name": "Huaquechula",
    "seatName": "Huaquechula",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21070",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "070",
    "name": "Huatlatlauca",
    "seatName": "Huatlatlauca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21071",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "071",
    "name": "Huauchinango",
    "seatName": "Huauchinango",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21072",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "072",
    "name": "Huehuetla",
    "seatName": "Huehuetla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21073",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "073",
    "name": "Huehuetlán el Chico",
    "seatName": "Huehuetlán el Chico",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21074",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "074",
    "name": "Huejotzingo",
    "seatName": "Huejotzingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21075",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "075",
    "name": "Hueyapan",
    "seatName": "Hueyapan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21076",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "076",
    "name": "Hueytamalco",
    "seatName": "Hueytamalco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21077",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "077",
    "name": "Hueytlalpan",
    "seatName": "Hueytlalpan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21078",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "078",
    "name": "Huitzilan de Serdán",
    "seatName": "Huitzilan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21079",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "079",
    "name": "Huitziltepec",
    "seatName": "Santa Clara Huitziltepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21080",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "080",
    "name": "Atlequizayan",
    "seatName": "Atlequizayan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21081",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "081",
    "name": "Ixcamilpa de Guerrero",
    "seatName": "Ixcamilpa",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21082",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "082",
    "name": "Ixcaquixtla",
    "seatName": "San Juan Ixcaquixtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21083",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "083",
    "name": "Ixtacamaxtitlán",
    "seatName": "Ixtacamaxtitlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21084",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "084",
    "name": "Ixtepec",
    "seatName": "Ixtepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21085",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "085",
    "name": "Izúcar de Matamoros",
    "seatName": "Izúcar de Matamoros",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21086",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "086",
    "name": "Jalpan",
    "seatName": "Jalpan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21087",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "087",
    "name": "Jolalpan",
    "seatName": "Jolalpan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21088",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "088",
    "name": "Jonotla",
    "seatName": "Jonotla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21089",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "089",
    "name": "Jopala",
    "seatName": "Jopala",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21090",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "090",
    "name": "Juan C. Bonilla",
    "seatName": "Cuanalá",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21091",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "091",
    "name": "Juan Galindo",
    "seatName": "Nuevo Necaxa",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21092",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "092",
    "name": "Juan N. Méndez",
    "seatName": "Atenayuca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21093",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "093",
    "name": "Lafragua",
    "seatName": "Saltillo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21094",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "094",
    "name": "Libres",
    "seatName": "Libres",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21095",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "095",
    "name": "La Magdalena Tlatlauquitepec",
    "seatName": "La Magdalena Tlatlauquitepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21096",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "096",
    "name": "Mazapiltepec de Juárez",
    "seatName": "Mazapiltepec de Juárez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21097",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "097",
    "name": "Mixtla",
    "seatName": "San Francisco Mixtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21098",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "098",
    "name": "Molcaxac",
    "seatName": "Molcaxac",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21099",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "099",
    "name": "Cañada Morelos",
    "seatName": "Morelos Cañada",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21100",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "100",
    "name": "Naupan",
    "seatName": "Naupan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21101",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "101",
    "name": "Nauzontla",
    "seatName": "Nauzontla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21102",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "102",
    "name": "Nealtican",
    "seatName": "San Buenaventura Nealtican",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21103",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "103",
    "name": "Nicolás Bravo",
    "seatName": "Nicolás Bravo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21104",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "104",
    "name": "Nopalucan",
    "seatName": "Nopalucan de la Granja",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21105",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "105",
    "name": "Ocotepec",
    "seatName": "Ocotepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21106",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "106",
    "name": "Ocoyucan",
    "seatName": "Santa Clara Ocoyucan",
    "isInitialHub": true,
    "initialLocality": "San Bernabé Temoxtitla"
  },
  {
    "inegiCode": "21107",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "107",
    "name": "Olintla",
    "seatName": "Olintla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21108",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "108",
    "name": "Oriental",
    "seatName": "Oriental",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21109",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "109",
    "name": "Pahuatlán",
    "seatName": "Pahuatlán de Valle",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21110",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "110",
    "name": "Palmar de Bravo",
    "seatName": "Palmar de Bravo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21111",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "111",
    "name": "Pantepec",
    "seatName": "Pantepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21112",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "112",
    "name": "Petlalcingo",
    "seatName": "Petlalcingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21113",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "113",
    "name": "Piaxtla",
    "seatName": "Piaxtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21114",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "114",
    "name": "Puebla",
    "seatName": "Heroica Puebla de Zaragoza",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21115",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "115",
    "name": "Quecholac",
    "seatName": "Quecholac",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21116",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "116",
    "name": "Quimixtlán",
    "seatName": "Quimixtlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21117",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "117",
    "name": "Rafael Lara Grajales",
    "seatName": "Rafael Lara Grajales",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21118",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "118",
    "name": "Los Reyes de Juárez",
    "seatName": "Los Reyes de Juárez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21119",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "119",
    "name": "San Andrés Cholula",
    "seatName": "San Andrés Cholula",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21120",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "120",
    "name": "San Antonio Cañada",
    "seatName": "San Antonio Cañada",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21121",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "121",
    "name": "San Diego La Mesa Tochimiltzingo",
    "seatName": "Tochimiltzingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21122",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "122",
    "name": "San Felipe Teotlalcingo",
    "seatName": "San Felipe Teotlalcingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21123",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "123",
    "name": "San Felipe Tepatlán",
    "seatName": "San Felipe Tepatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21124",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "124",
    "name": "San Gabriel Chilac",
    "seatName": "San Gabriel Chilac",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21125",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "125",
    "name": "San Gregorio Atzompa",
    "seatName": "San Gregorio Atzompa",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21126",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "126",
    "name": "San Jerónimo Tecuanipan",
    "seatName": "San Jerónimo Tecuanipan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21127",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "127",
    "name": "San Jerónimo Xayacatlán",
    "seatName": "San Jerónimo Xayacatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21128",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "128",
    "name": "San José Chiapa",
    "seatName": "San José Chiapa",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21129",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "129",
    "name": "San José Miahuatlán",
    "seatName": "San José Miahuatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21130",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "130",
    "name": "San Juan Atenco",
    "seatName": "San Juan Atenco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21131",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "131",
    "name": "San Juan Atzompa",
    "seatName": "San Juan Atzompa",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21132",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "132",
    "name": "San Martín Texmelucan",
    "seatName": "San Martín Texmelucan de Labastida",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21133",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "133",
    "name": "San Martín Totoltepec",
    "seatName": "San Martín Totoltepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21134",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "134",
    "name": "San Matías Tlalancaleca",
    "seatName": "San Matías Tlalancaleca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21135",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "135",
    "name": "San Miguel Ixitlán",
    "seatName": "San Miguel Ixitlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21136",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "136",
    "name": "San Miguel Xoxtla",
    "seatName": "San Miguel Xoxtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21137",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "137",
    "name": "San Nicolás Buenos Aires",
    "seatName": "San Nicolás Buenos Aires",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21138",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "138",
    "name": "San Nicolás de los Ranchos",
    "seatName": "San Nicolás de los Ranchos",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21139",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "139",
    "name": "San Pablo Anicano",
    "seatName": "San Pablo Anicano",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21140",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "140",
    "name": "San Pedro Cholula",
    "seatName": "Cholula de Rivadavia",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21141",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "141",
    "name": "San Pedro Yeloixtlahuaca",
    "seatName": "San Pedro Yeloixtlahuaca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21142",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "142",
    "name": "San Salvador el Seco",
    "seatName": "San Salvador el Seco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21143",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "143",
    "name": "San Salvador el Verde",
    "seatName": "San Salvador el Verde",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21144",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "144",
    "name": "San Salvador Huixcolotla",
    "seatName": "San Salvador Huixcolotla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21145",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "145",
    "name": "San Sebastián Tlacotepec",
    "seatName": "Tlacotepec de Porfirio Díaz",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21146",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "146",
    "name": "Santa Catarina Tlaltempan",
    "seatName": "Santa Catarina Tlaltempan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21147",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "147",
    "name": "Santa Inés Ahuatempan",
    "seatName": "Santa Inés Ahuatempan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21148",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "148",
    "name": "Santa Isabel Cholula",
    "seatName": "Santa Isabel Cholula",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21149",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "149",
    "name": "Santiago Miahuatlán",
    "seatName": "Santiago Miahuatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21150",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "150",
    "name": "Huehuetlán el Grande",
    "seatName": "Santo Domingo Huehuetlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21151",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "151",
    "name": "Santo Tomás Hueyotlipan",
    "seatName": "Santo Tomás Hueyotlipan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21152",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "152",
    "name": "Soltepec",
    "seatName": "Soltepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21153",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "153",
    "name": "Tecali de Herrera",
    "seatName": "Tecali de Herrera",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21154",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "154",
    "name": "Tecamachalco",
    "seatName": "Tecamachalco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21155",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "155",
    "name": "Tecomatlán",
    "seatName": "Tecomatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21156",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "156",
    "name": "Tehuacán",
    "seatName": "Tehuacán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21157",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "157",
    "name": "Tehuitzingo",
    "seatName": "Tehuitzingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21158",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "158",
    "name": "Tenampulco",
    "seatName": "Tenampulco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21159",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "159",
    "name": "Teopantlán",
    "seatName": "Teopantlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21160",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "160",
    "name": "Teotlalco",
    "seatName": "Teotlalco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21161",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "161",
    "name": "Tepanco de López",
    "seatName": "Tepanco de López",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21162",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "162",
    "name": "Tepango de Rodríguez",
    "seatName": "Tepango de Rodríguez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21163",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "163",
    "name": "Tepatlaxco de Hidalgo",
    "seatName": "Tepatlaxco de Hidalgo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21164",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "164",
    "name": "Tepeaca",
    "seatName": "Tepeaca de Negrete",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21165",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "165",
    "name": "Tepemaxalco",
    "seatName": "Tepemaxalco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21166",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "166",
    "name": "Tepeojuma",
    "seatName": "Tepeojuma",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21167",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "167",
    "name": "Tepetzintla",
    "seatName": "Tepetzintla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21168",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "168",
    "name": "Tepexco",
    "seatName": "Tepexco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21169",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "169",
    "name": "Tepexi de Rodríguez",
    "seatName": "Tepexi de Rodríguez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21170",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "170",
    "name": "Tepeyahualco",
    "seatName": "Tepeyahualco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21171",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "171",
    "name": "Tepeyahualco de Cuauhtémoc",
    "seatName": "Tepeyahualco de Cuauhtémoc",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21172",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "172",
    "name": "Tetela de Ocampo",
    "seatName": "Tetela de Ocampo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21173",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "173",
    "name": "Teteles de Ávila Castillo",
    "seatName": "Teteles de Ávila Castillo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21174",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "174",
    "name": "Teziutlán",
    "seatName": "Teziutlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21175",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "175",
    "name": "Tianguismanalco",
    "seatName": "Tianguismanalco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21176",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "176",
    "name": "Tilapa",
    "seatName": "Tilapa",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21177",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "177",
    "name": "Tlacotepec de Benito Juárez",
    "seatName": "Tlacotepec de Benito Juárez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21178",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "178",
    "name": "Tlacuilotepec",
    "seatName": "Tlacuilotepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21179",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "179",
    "name": "Tlachichuca",
    "seatName": "Tlachichuca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21180",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "180",
    "name": "Tlahuapan",
    "seatName": "Santa Rita Tlahuapan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21181",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "181",
    "name": "Tlaltenango",
    "seatName": "Tlaltenango",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21182",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "182",
    "name": "Tlanepantla",
    "seatName": "Tlanepantla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21183",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "183",
    "name": "Tlaola",
    "seatName": "Tlaola",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21184",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "184",
    "name": "Tlapacoya",
    "seatName": "Tlapacoya",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21185",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "185",
    "name": "Tlapanalá",
    "seatName": "Tlapanalá",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21186",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "186",
    "name": "Tlatlauquitepec",
    "seatName": "Tlatlauquitepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21187",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "187",
    "name": "Tlaxco",
    "seatName": "Tlaxco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21188",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "188",
    "name": "Tochimilco",
    "seatName": "Tochimilco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21189",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "189",
    "name": "Tochtepec",
    "seatName": "Tochtepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21190",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "190",
    "name": "Totoltepec de Guerrero",
    "seatName": "Totoltepec de Guerrero",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21191",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "191",
    "name": "Tulcingo",
    "seatName": "Tulcingo de Valle",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21192",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "192",
    "name": "Tuzamapan de Galeana",
    "seatName": "Tuzamapan de Galeana",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21193",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "193",
    "name": "Tzicatlacoyan",
    "seatName": "Tzicatlacoyan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21194",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "194",
    "name": "Venustiano Carranza",
    "seatName": "Venustiano Carranza",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21195",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "195",
    "name": "Vicente Guerrero",
    "seatName": "Santa María del Monte",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21196",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "196",
    "name": "Xayacatlán de Bravo",
    "seatName": "Xayacatlán de Bravo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21197",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "197",
    "name": "Xicotepec",
    "seatName": "Xicotepec de Juárez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21198",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "198",
    "name": "Xicotlán",
    "seatName": "Xicotlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21199",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "199",
    "name": "Xiutetelco",
    "seatName": "Xiutetelco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21200",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "200",
    "name": "Xochiapulco",
    "seatName": "Cinco de Mayo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21201",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "201",
    "name": "Xochiltepec",
    "seatName": "Xochiltepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21202",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "202",
    "name": "Xochitlán de Vicente Suárez",
    "seatName": "Xochitlán de Vicente Suárez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21203",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "203",
    "name": "Xochitlán Todos Santos",
    "seatName": "Xochitlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21204",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "204",
    "name": "Yaonáhuac",
    "seatName": "Yaonáhuac",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21205",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "205",
    "name": "Yehualtepec",
    "seatName": "Yehualtepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21206",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "206",
    "name": "Zacapala",
    "seatName": "Zacapala",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21207",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "207",
    "name": "Zacapoaxtla",
    "seatName": "Zacapoaxtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21208",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "208",
    "name": "Zacatlán",
    "seatName": "Zacatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21209",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "209",
    "name": "Zapotitlán",
    "seatName": "Zapotitlán Salinas",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21210",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "210",
    "name": "Zapotitlán de Méndez",
    "seatName": "Zapotitlán de Méndez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21211",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "211",
    "name": "Zaragoza",
    "seatName": "Zaragoza",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21212",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "212",
    "name": "Zautla",
    "seatName": "Zautla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21213",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "213",
    "name": "Zihuateutla",
    "seatName": "Zihuateutla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21214",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "214",
    "name": "Zinacatepec",
    "seatName": "San Sebastián Zinacatepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21215",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "215",
    "name": "Zongozotla",
    "seatName": "Zongozotla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21216",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "216",
    "name": "Zoquiapan",
    "seatName": "Zoquiapan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "21217",
    "stateCode": "21",
    "stateName": "Puebla",
    "municipalityCode": "217",
    "name": "Zoquitlán",
    "seatName": "Zoquitlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29001",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "001",
    "name": "Amaxac de Guerrero",
    "seatName": "Amaxac de Guerrero",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29002",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "002",
    "name": "Apetatitlán de Antonio Carvajal",
    "seatName": "Apetatitlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29003",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "003",
    "name": "Atlangatepec",
    "seatName": "Atlangatepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29004",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "004",
    "name": "Atltzayanca",
    "seatName": "Atlzayanca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29005",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "005",
    "name": "Apizaco",
    "seatName": "Ciudad de Apizaco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29006",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "006",
    "name": "Calpulalpan",
    "seatName": "Calpulalpan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29007",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "007",
    "name": "El Carmen Tequexquitla",
    "seatName": "El Carmen Tequexquitla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29008",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "008",
    "name": "Cuapiaxtla",
    "seatName": "Cuapiaxtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29009",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "009",
    "name": "Cuaxomulco",
    "seatName": "Cuaxomulco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29010",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "010",
    "name": "Chiautempan",
    "seatName": "Santa Ana Chiautempan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29011",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "011",
    "name": "Muñoz de Domingo Arenas",
    "seatName": "Muñoz",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29012",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "012",
    "name": "Españita",
    "seatName": "Españita",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29013",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "013",
    "name": "Huamantla",
    "seatName": "Huamantla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29014",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "014",
    "name": "Hueyotlipan",
    "seatName": "Hueyotlipan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29015",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "015",
    "name": "Ixtacuixtla de Mariano Matamoros",
    "seatName": "Villa Mariano Matamoros",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29016",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "016",
    "name": "Ixtenco",
    "seatName": "Ixtenco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29017",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "017",
    "name": "Mazatecochco de José María Morelos",
    "seatName": "Mazatecochco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29018",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "018",
    "name": "Contla de Juan Cuamatzi",
    "seatName": "Contla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29019",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "019",
    "name": "Tepetitla de Lardizábal",
    "seatName": "Tepetitla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29020",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "020",
    "name": "Sanctórum de Lázaro Cárdenas",
    "seatName": "Sanctórum",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29021",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "021",
    "name": "Nanacamilpa de Mariano Arista",
    "seatName": "Ciudad de Nanacamilpa",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29022",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "022",
    "name": "Acuamanala de Miguel Hidalgo",
    "seatName": "Acuamanala",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29023",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "023",
    "name": "Natívitas",
    "seatName": "Natívitas",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29024",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "024",
    "name": "Panotla",
    "seatName": "Panotla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29025",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "025",
    "name": "San Pablo del Monte",
    "seatName": "San Pablo del Monte",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29026",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "026",
    "name": "Santa Cruz Tlaxcala",
    "seatName": "Santa Cruz Tlaxcala",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29027",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "027",
    "name": "Tenancingo",
    "seatName": "Tenancingo",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29028",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "028",
    "name": "Teolocholco",
    "seatName": "Teolocholco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29029",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "029",
    "name": "Tepeyanco",
    "seatName": "Tepeyanco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29030",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "030",
    "name": "Terrenate",
    "seatName": "Terrenate",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29031",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "031",
    "name": "Tetla de la Solidaridad",
    "seatName": "Tetla de la Solidaridad",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29032",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "032",
    "name": "Tetlatlahuca",
    "seatName": "Tetlatlahuca",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29033",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "033",
    "name": "Tlaxcala",
    "seatName": "Tlaxcala de Xicohténcatl",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29034",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "034",
    "name": "Tlaxco",
    "seatName": "Tlaxco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29035",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "035",
    "name": "Tocatlán",
    "seatName": "Tocatlán",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29036",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "036",
    "name": "Totolac",
    "seatName": "San Juan Totolac",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29037",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "037",
    "name": "Ziltlaltépec de Trinidad Sánchez Santos",
    "seatName": "Zitlaltepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29038",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "038",
    "name": "Tzompantepec",
    "seatName": "Tzompantepec",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29039",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "039",
    "name": "Xaloztoc",
    "seatName": "San Cosme Xalostoc",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29040",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "040",
    "name": "Xaltocan",
    "seatName": "Xaltocan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29041",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "041",
    "name": "Papalotla de Xicohténcatl",
    "seatName": "Papalotla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29042",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "042",
    "name": "Xicohtzinco",
    "seatName": "Xicohtzinco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29043",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "043",
    "name": "Yauhquemehcan",
    "seatName": "San Dionisio Yauhquemehcan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29044",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "044",
    "name": "Zacatelco",
    "seatName": "Zacatelco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29045",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "045",
    "name": "Benito Juárez",
    "seatName": "Benito Juárez",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29046",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "046",
    "name": "Emiliano Zapata",
    "seatName": "Emiliano Zapata",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29047",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "047",
    "name": "Lázaro Cárdenas",
    "seatName": "Lázaro Cárdenas",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29048",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "048",
    "name": "La Magdalena Tlaltelulco",
    "seatName": "La Magdalena Tlaltelulco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29049",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "049",
    "name": "San Damián Texoloc",
    "seatName": "San Damián Texoloc",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29050",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "050",
    "name": "San Francisco Tetlanohcan",
    "seatName": "San Francisco Tetlanohcan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29051",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "051",
    "name": "San Jerónimo Zacualpan",
    "seatName": "San Jerónimo Zacualpan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29052",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "052",
    "name": "San José Teacalco",
    "seatName": "San José Teacalco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29053",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "053",
    "name": "San Juan Huactzinco",
    "seatName": "San Juan Huactzinco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29054",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "054",
    "name": "San Lorenzo Axocomanitla",
    "seatName": "San Lorenzo Axocomanitla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29055",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "055",
    "name": "San Lucas Tecopilco",
    "seatName": "San Lucas Tecopilco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29056",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "056",
    "name": "Santa Ana Nopalucan",
    "seatName": "Santa Ana Nopalucan",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29057",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "057",
    "name": "Santa Apolonia Teacalco",
    "seatName": "Santa Apolonia Teacalco",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29058",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "058",
    "name": "Santa Catarina Ayometla",
    "seatName": "Santa Catarina Ayometla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29059",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "059",
    "name": "Santa Cruz Quilehtla",
    "seatName": "Santa Cruz Quilehtla",
    "isInitialHub": false,
    "initialLocality": null
  },
  {
    "inegiCode": "29060",
    "stateCode": "29",
    "stateName": "Tlaxcala",
    "municipalityCode": "060",
    "name": "Santa Isabel Xiloxoxtla",
    "seatName": "Santa Isabel Xiloxoxtla",
    "isInitialHub": false,
    "initialLocality": null
  }
];

const BY_INEGI_CODE = new Map<string, CoverageMunicipality>(
  COVERAGE_MUNICIPALITIES.map((m) => [m.inegiCode, m])
);

export function normalizeSearchText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function getMunicipalityByCode(inegiCode: string | null | undefined): CoverageMunicipality | null {
  if (!inegiCode) return null;
  return BY_INEGI_CODE.get(String(inegiCode).trim()) || null;
}

export function isValidCoverageMunicipalityCode(inegiCode: string | null | undefined): boolean {
  return Boolean(getMunicipalityByCode(inegiCode));
}

export function formatMunicipalityDisplay(m: CoverageMunicipality): string {
  if (m.isInitialHub && m.initialLocality) {
    return `${m.name}, ${m.stateName} (${m.initialLocality})`;
  }
  return `${m.name}, ${m.stateName}`;
}

export function searchCoverageMunicipalities(options: {
  query?: string;
  state?: "all" | "Puebla" | "Tlaxcala" | "21" | "29";
  limit?: number;
} = {}): CoverageMunicipality[] {
  const stateOpt = options.state || "all";
  const q = normalizeSearchText(options.query || "");
  const limit = typeof options.limit === "number" && options.limit > 0 ? options.limit : 300;

  const stateFiltered = COVERAGE_MUNICIPALITIES.filter((m) => {
    if (stateOpt === "all") return true;
    if (stateOpt === "21" || stateOpt === "Puebla") return m.stateCode === "21";
    if (stateOpt === "29" || stateOpt === "Tlaxcala") return m.stateCode === "29";
    return true;
  });

  if (!q) {
    return [...stateFiltered]
      .sort((a, b) => {
        if (a.isInitialHub !== b.isInitialHub) return a.isInitialHub ? -1 : 1;
        if (a.stateName !== b.stateName) return a.stateName.localeCompare(b.stateName, "es");
        return a.name.localeCompare(b.name, "es");
      })
      .slice(0, limit);
  }

  const scored: Array<{ item: CoverageMunicipality; score: number }> = [];
  for (const m of stateFiltered) {
    const normName = normalizeSearchText(m.name);
    const normSeat = normalizeSearchText(m.seatName);
    const normLoc = m.initialLocality ? normalizeSearchText(m.initialLocality) : "";
    const normState = normalizeSearchText(m.stateName);
    const full = `${normName} ${normSeat} ${normLoc} ${normState} ${m.inegiCode}`;

    if (!full.includes(q)) continue;

    let score = 50;
    if (m.inegiCode === q) score = 0;
    else if (normName === q || (normLoc && normLoc === q)) score = 1;
    else if (normName.startsWith(q)) score = 5;
    else if (normLoc && normLoc.includes(q)) score = 8;
    else if (normSeat.startsWith(q)) score = 12;
    else if (normName.includes(q)) score = 20;
    else if (normSeat.includes(q)) score = 30;

    if (m.isInitialHub) score -= 0.5;
    scored.push({ item: m, score });
  }

  return scored
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      return a.item.name.localeCompare(b.item.name, "es");
    })
    .slice(0, limit)
    .map((s) => s.item);
}
