ENTRY(sensor_start)

SECTIONS
{
    .text 0x40380000 : ALIGN(4)
    {
        *(.literal .literal.*)
        KEEP(*(.entry))
        *(.text .text.*)
    }

    /DISCARD/ : { *(.comment .note.* .eh_frame .xtensa.*) }
}
