<template>
  <svg class="paper-flight" viewBox="0 0 600 224" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="wing" x1="0" y1="1" x2="1" y2="0">
        <stop stop-color="#87bda1"/><stop offset="1" stop-color="#d9efcb"/>
      </linearGradient>
      <linearGradient id="fold" x1="0" y1="0" x2=".8" y2="1">
        <stop stop-color="#468a71"/><stop offset="1" stop-color="#125146"/>
      </linearGradient>
      <linearGradient id="sun" x1=".2" y1="0" x2=".6" y2="1">
        <stop stop-color="#f4c474"/><stop offset="1" stop-color="#f6df9c" stop-opacity=".32"/>
      </linearGradient>
    </defs>
    <circle cx="456" cy="104" r="83" fill="url(#sun)"/>
    <g stroke="#659b85" stroke-opacity=".42" stroke-width="1">
      <circle cx="456" cy="104" r="99" stroke-dasharray="1 6"/>
      <path d="M552 40h14m-7-7v14M286 60h10m-5-5v10M216 172h10m-5-5v10"/>
    </g>
    <circle cx="15" cy="160" r="11" fill="#36755e" fill-opacity=".12"/>
    <circle cx="15" cy="160" r="4" fill="#36755e"/>
    <path d="M15 160C110 160 99 80 177 86C237 91 208 165 171 136C136 108 213 38 266 112Q314 179 386 124"
      stroke="#52816e" stroke-width="1.7" stroke-linecap="round" stroke-dasharray="5 7" class="flight-path"/>
    <g class="plane">
      <path d="M306 86 533 33 382 122Z" fill="url(#wing)"/>
      <path d="M382 122 533 33 393 174Z" fill="#123f36"/>
      <path d="M393 174 412 123 533 33Z" fill="#91c7ae"/>
      <path d="M412 123 533 33 476 183Z" fill="url(#fold)"/>
      <path d="M306 86 533 33 412 123" stroke="white" stroke-opacity=".72" stroke-width="1.5"/>
    </g>
  </svg>
</template>
