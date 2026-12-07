# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Estudiantes y docentes de Arquitectura de Computadoras de la UTM en contexto de laboratorio y prácticas académicas, trabajando en laptop o escritorio. Su trabajo principal es compilar y traducir código C/ASM hacia `Instruction_Memory.vhd` para el procesador VHDL del curso y depurar ciclo a ciclo los riesgos del pipeline.

## Product Purpose

Proveer un entorno web completo —sin instalación ni backend— para compilar, traducir bidireccionalmente y simular el procesador segmentado RV32I de la UTM. El éxito significa que el código y el archivo `Instruction_Memory.vhd` generados funcionen tal cual en el hardware VHDL del curso y que estudiantes y docentes puedan inspeccionar y comprender cada riesgo del pipeline con precisión ciclo a ciclo.

## Positioning

Fidelidad exacta 1:1 con el procesador RV32I VHDL de la UTM: subconjunto estricto de 27 instrucciones (formatos R, I, L, S y B), resolución real de riesgos idéntica a `Top.vhd` y exportación directa a `Instruction_Memory.vhd` / `MemoriaInstrucciones.vhd`. Es un posicionamiento que simuladores genéricos como RARS o Venus no pueden replicar fielmente para el hardware del curso.

## Operating Context

- Laboratorio y prácticas del curso de Arquitectura de Computadoras de la UTM, en navegadores de escritorio y laptop.
- Aplicación web estática (SPA) ejecutada 100% del lado del cliente y desplegada en GitHub Pages, sin servidor ni instalación local.
- El flujo conecta la escritura/traducción de programas en el navegador con la exportación de `Instruction_Memory.vhd` / `MemoriaInstrucciones.vhd` hacia el proyecto VHDL real (`Top.vhd`, `Control_Unit.vhd`) y enlaza a emuladores externos (RARS, MARS, QtSPIM, CPUlator) para validar salidas de otras ISAs.

## Capabilities and Constraints

**Capacidades confirmadas:**
- **Compilador y traductor bidireccional:** Mini-C → RV32I UTM Básico (subconjunto estricto de 27 instrucciones R/I/L/S/B) y Multi-C → RV32I Estándar, MIPS32, ARM32/ARMv7 UAL y x86-32 (NASM); traducción exacta `ASM ↔ BIN (hex/bin/bytes) ↔ VHDL` (`Instruction_Memory.vhd` / `MemoriaInstrucciones.vhd`), inspector de campos de 32 bits, analizador estático de riesgos e inserción automática de NOPs.
- **Simulador fiel al datapath VHDL:** modo segmentado de 5 etapas (`IF/ID/EX/MEM/WB`) con Forwarding EX→EX y MEM→EX, bypass combinacional WB→ID en `BancoDeRegistros`, Load-Use Stall de 1 ciclo (`id_ex_bubble=1`) y Branch Flush de 2 ciclos resuelto en EX; modo monociclo; diagrama SVG del datapath; narrador por ciclo; diagrama de Gantt; visor de señales (waveforms); comparador monociclo vs segmentado; inspector de registros/RAM; y vista dividida sincronizada con el editor.
- **Material de apoyo y modos de interfaz:** 5 programas de ejemplo integrados, guía técnica con emuladores externos y 4 temas integrados (`UTM Ingeniería (Oscuro)`, `Laboratorio Claro`, `Navidad` con sintetizador chiptune 8-bit opcional y `Retro CRT`).

**Restricciones duraderas:**
- Fidelidad estricta al hardware VHDL de la UTM: solo 27 instrucciones reales (R, I, L, S, B; sin `jal`, `jalr`, `lui` ni `auipc` en modo básico UTM — saltos incondicionales vía `beq x0, x0, etiqueta` y constantes de 32 bits vía `addi` + `slli`), registros `x28`/`x29` reservados y simulación fiel a `Top.vhd`.
- Ejecución 100% del lado del cliente como sitio estático para GitHub Pages (sin backend ni verificación GHDL en el servidor).
- Prioridad de uso en escritorio y laptop (no es requisito adaptar la experiencia completa del simulador a teléfonos pequeños).

**Decisiones explícitamente abiertas:**
- Soporte futuro para extensiones del datapath (como `jal`/`jalr`) o descompilación `ASM → C` aún no definido.
- No se ha establecido un estándar formal específico de accesibilidad institucional.

## Brand Commitments

- **Nombre fijo:** `UTM · RV32I Studio`.
- **Idioma y voz:** Español técnico.
- **Funciones de producto a conservar:** los 4 temas actuales (`UTM Ingeniería (Oscuro)`, `Laboratorio Claro`, `Navidad` con reproductor chiptune 8-bit y `Retro CRT`).
- **Restricciones visuales vinculantes declaradas por el usuario (registradas tal cual, sin expandir):**
  - Estética de instrumento electrónico de precisión (referencias vinculantes: Saleae Logic 2, Teenage Engineering, Zed Editor).
  - Tipografía técnica con personalidad: `IBM Plex Sans` + `IBM Plex Mono` o `Archivo` + `IBM Plex Mono`; prohibido `Space Grotesk` e `Inter`.
  - Controles táctiles tipo hardware, contraste limpio y cero aspecto genérico de dashboard oscuro de IA.

## Evidence on Hand

- **Programas de ejemplo reales (`src/core/examples.ts`):** Fibonacci 10 términos (ASM RV32I), Conjetura de Collatz N=5000 (Mini-C), Fibonacci 5000 real de `Instruction_Memory.vhd` (ASM RV32I), Laboratorio de Riesgos (ASM RV32I) y ejemplo Multi-ISA con funciones (C).
- **Suite de pruebas automatizadas (`npm test`):** `src/core/__tests__/compilers.test.ts` y `src/core/__tests__/engine.test.ts`.
- **Guía técnica integrada (`src/components/modals/GuideModal.tsx`):** tabla de las 27 instrucciones UTM, explicación de riesgos en `Top.vhd` y enlaces verificados a RARS, MARS, QtSPIM y CPUlator.
- **Referencia VHDL local (`_referencia/procesador_vhdl/`):** `Top.vhd`, `Control_Unit.vhd`, `Forwarding_Unit.vhd`, `Hazard_Detection_Unit.vhd`, `BancoDeRegistros.vhd`, `Instruction_Memory.vhd` (carpeta ignorada en git, solo referencia local).
- **Ausencias que el trabajo futuro no debe inventar:** no hay testimonios de estudiantes/docentes, métricas de adopción, logotipo institucional oficial de la UTM en el repositorio ni servicio backend/GHDL en vivo.

## Product Principles

1. **Fidelidad al hardware antes que conveniencia genérica:** toda traducción, análisis estático y simulación debe coincidir exactamente con el procesador VHDL de la UTM (`Top.vhd`, 27 instrucciones y registros reservados).
2. **Flujo completo sin fricción en el navegador:** pasar de código fuente a `Instruction_Memory.vhd` y depuración del pipeline en un solo lugar, 100% cliente estático y sin instalación.
3. **Transparencia pedagógica del pipeline:** hacer observables los eventos reales de hardware (forwarding, stall, flush, bypass) conectados directamente con las instrucciones del programa en sesiones de escritorio/laptop.
4. **Rigor de instrumento técnico con identidad propia:** mantener la marca en español técnico, las funciones identitarias existentes (incluidos los 4 temas) y las restricciones de identidad vinculantes sin caer en fórmulas genéricas.
