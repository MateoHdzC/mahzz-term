if [[ -n ${MAHZZ_ZDOTDIR+x} ]]; then
  export ZDOTDIR=$MAHZZ_ZDOTDIR
  unset MAHZZ_ZDOTDIR
else
  unset ZDOTDIR
fi
[[ -f ${ZDOTDIR:-$HOME}/.zshenv ]] && source "${ZDOTDIR:-$HOME}/.zshenv"

if [[ -o interactive ]]; then
  __mahzz_b64() { printf '%s' "$1" | /usr/bin/base64 | /usr/bin/tr -d '\n' }
  __mahzz_marca() { printf '\033]133;%s\007' "$1" }

  __mahzz_rama() {
    emulate -L zsh
    local d=$PWD h
    while [[ -n $d ]]; do
      if [[ -e $d/.git ]]; then
        h=$d/.git/HEAD
        if [[ -f $d/.git ]]; then
          h=${"$(<$d/.git)"#gitdir: }
          [[ $h == /* ]] || h=$d/$h
          h=$h/HEAD
        fi
        [[ -r $h ]] || return
        h=$(<$h)
        if [[ $h == 'ref: refs/heads/'* ]]; then
          printf '%s' "${h#ref: refs/heads/}"
        else
          printf '%.7s' "$h"
        fi
        return
      fi
      d=${d%/*}
    done
  }

  __mahzz_aceptar() {
    if [[ $BUFFER == '#mahzz:'* ]]; then
      BUFFER=$(printf '%s' "${BUFFER#\#mahzz:}" | /usr/bin/base64 --decode)
      CURSOR=$#BUFFER
    fi
    zle .accept-line
  }

  __mahzz_preexec() {
    __mahzz_marca "C;$(__mahzz_b64 "${1:-$3}")"
  }

  __mahzz_precmd() {
    local codigo=$? firma marcas
    unsetopt PROMPT_SP PROMPT_CR
    if [[ -z $__mahzz_listo ]]; then
      typeset -g __mahzz_listo=1
      zle -N accept-line __mahzz_aceptar
    fi
    marcas="$(__mahzz_marca "D;$codigo")"$'\033[2J\033[3J\033[H'
    firma="${#aliases}|${#functions}|$PATH"
    if [[ $firma != $__mahzz_firma ]]; then
      typeset -g __mahzz_firma=$firma
      marcas+=$(__mahzz_marca "L;$(__mahzz_b64 "${(F)${(k)aliases}}"$'\n'"${(F)${(k)functions}}")")
      marcas+=$(__mahzz_marca "P;$(__mahzz_b64 "$PATH")")
    fi
    marcas+=$(__mahzz_marca "W;$(__mahzz_b64 "$PWD")")
    marcas+=$(__mahzz_marca "A;$(__mahzz_b64 "$(__mahzz_rama)")")
    print -rn -- "$marcas"
  }

  typeset -g __mahzz_remoto="exec sh -c 'command -v bash >/dev/null 2>&1 && command -v base64 >/dev/null 2>&1 && f=\$(mktemp) && printf %s __MAHZZ_REMOTO__ | base64 -d > \$f && MAHZZ_RC=\$f exec bash --rcfile \$f -i; exec \${SHELL:-sh} -l'"

  function ssh {
    emulate -L zsh
    local destino='' interactiva=1 argumento letra
    integer i=1
    while (( i <= $# )); do
      argumento=${@[i]}
      if [[ -z $destino && $argumento == -?* ]]; then
        letra=${argumento[2]}
        [[ $letra == [NTfVGOQW] ]] && interactiva=0
        [[ ${#argumento} -eq 2 && $letra == [bcDEeFIiJLlmOopQRSWw] ]] && (( i++ ))
      elif [[ -z $destino ]]; then
        destino=$argumento
      else
        interactiva=0
      fi
      (( i++ ))
    done
    if [[ -n $destino && $interactiva == 1 ]]; then
      command ssh -t "$@" "$__mahzz_remoto"
    else
      command ssh "$@"
    fi
  }

  function mahzz {
    emulate -L zsh
    local orden="$*"
    if [[ $orden =~ '^(--resume|-r)( +[0-9]+)?$' || $orden == (--agentes|--cambios) ]]; then
      __mahzz_marca "X;$(__mahzz_b64 "${orden/#-r/--resume}")"
      return
    fi
    if [[ -n $orden && $orden != (--help|-h) ]]; then
      print -P "%F{red}mahzz: no conozco '${orden//\%/%%}'%f"
    fi
    print -P '%F{magenta}MahzzTerm%f'
    print '  mahzz --resume      elegir una sesión anterior y abrir sus pestañas'
    print '  mahzz --resume 2    abrir directo la segunda sesión más reciente'
    print '  mahzz --agentes     ver los agentes que están corriendo'
    print '  mahzz --cambios     revisar los cambios del repositorio'
  }

  typeset -ga precmd_functions preexec_functions
  precmd_functions=(__mahzz_precmd $precmd_functions)
  preexec_functions=(__mahzz_preexec $preexec_functions)
fi
