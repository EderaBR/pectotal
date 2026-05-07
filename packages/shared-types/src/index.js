"use strict";
// ─── Business Units ───────────────────────────────────────────────────────────
Object.defineProperty(exports, "__esModule", { value: true });
exports.PerfilContab = exports.PerfilFamilia = exports.PerfilAgro = exports.PerfilImob = void 0;
// ─── Semantic Perfis per BU ───────────────────────────────────────────────────
var PerfilImob;
(function (PerfilImob) {
    PerfilImob["PROPRIETARIO"] = "proprietario";
    PerfilImob["GESTOR"] = "gestor";
    PerfilImob["LOCATARIO"] = "locatario";
    PerfilImob["CORRETOR"] = "corretor";
    PerfilImob["IMOBILIARIA"] = "imobiliaria";
    PerfilImob["MORADOR"] = "morador";
})(PerfilImob || (exports.PerfilImob = PerfilImob = {}));
var PerfilAgro;
(function (PerfilAgro) {
    PerfilAgro["PROPRIETARIO"] = "proprietario";
    PerfilAgro["GESTOR"] = "gestor";
    PerfilAgro["OPERACIONAL"] = "operacional";
    PerfilAgro["TECNICO"] = "tecnico";
})(PerfilAgro || (exports.PerfilAgro = PerfilAgro = {}));
var PerfilFamilia;
(function (PerfilFamilia) {
    PerfilFamilia["PATRIARCA"] = "patriarca";
    PerfilFamilia["GESTOR"] = "gestor";
    PerfilFamilia["MEMBRO"] = "membro";
})(PerfilFamilia || (exports.PerfilFamilia = PerfilFamilia = {}));
var PerfilContab;
(function (PerfilContab) {
    PerfilContab["PROPRIETARIO"] = "proprietario";
    PerfilContab["CONTADOR"] = "contador";
    PerfilContab["FINANCEIRO"] = "financeiro";
})(PerfilContab || (exports.PerfilContab = PerfilContab = {}));
//# sourceMappingURL=index.js.map